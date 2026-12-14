// "Yeni Görüşme Oluştur": görüşme bilgileri ve katılacak öğrenciler. Tek öğrenci ya da grup için TEK görüşme kaydı oluşur.
// Öğrenciler Öğrencilerim sayfasıyla aynı arama ve süzgeçlerle sunucudan sayfa sayfa gelir; seçim sayfalar arasında korunur.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api/client';
import { label, useDictionary } from '../../api/dictionary';
import { Alert, Avatar, Field, Modal, Spinner } from '../../components/ui';
import Combo from '../../components/Combo';
import DateField from '../../components/DateField';
import Icon from '../../components/icons';
import { Notice, PageNumbers } from '../../components/design';
import { formatCount } from '../../components/enterprise';
import { fromCampusInput, pageList } from './campus';
import { OnlineFields, isHttpsUrl } from '../../components/MeetingFields';

const PAGE = 5;
const MAX = 200;
const EMPTY = { q: '', classYear: '', educationType: '', enrollment: '', form: '' };
// 07:00 – 21:45, on beş dakikalık aralıklarla
const TIMES = Array.from({ length: 60 }, (_, i) => `${String(7 + Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`);
const query = (values) => {
  const p = new URLSearchParams();
  Object.entries(values).forEach(([k, v]) => { if (v !== '') p.set(k, v); });
  const s = p.toString();
  return s ? `?${s}` : '';
};
const pick = ({ _id, name, studentNo }) => ({ _id, name, studentNo });

export default function NewMeeting({ preselect, onClose, onSaved }) {
  const dict = useDictionary();
  const [info, setInfo] = useState({ date: '', time: '', subject: '', description: '', channel: 'in_person', platform: '', meetingUrl: '', summary: '' });
  const [filters, setFilters] = useState(EMPTY);
  const [text, setText] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [matching, setMatching] = useState([]); // süzgece uyan bütün öğrenciler (tüm sayfalar)
  const [selected, setSelected] = useState(() => new Map());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);
  const top = useRef(null);

  const change = (patch) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };
  useEffect(() => {
    if (text.trim() === filters.q) return undefined;
    const timer = setTimeout(() => change({ q: text.trim() }), 250);
    return () => clearTimeout(timer);
  }, [text, filters.q]);

  const listUrl = `/danisman/my-students${query({ ...filters, page: String(page), limit: String(PAGE) })}`;
  const allUrl = `/danisman/my-students/selection${query(filters)}`;
  const load = useCallback(() => {
    const id = ++latest.current;
    Promise.all([api(listUrl), api(allUrl)])
      .then(([list, all]) => {
        if (id !== latest.current) return;
        setData(list);
        setMatching(all.students);
      })
      .catch((e) => { if (id === latest.current) setError(e.message); });
  }, [listUrl, allUrl]);
  useEffect(load, [load]);

  // Başka sayfadan "görüşme planla" ile gelindiyse o öğrenci seçili açılır
  useEffect(() => {
    if (!preselect) return;
    api('/danisman/my-students/selection').then((r) => {
      const found = r.students.find((s) => s._id === preselect);
      if (found) setSelected((cur) => new Map(cur).set(found._id, pick(found)));
    }).catch(() => {});
  }, [preselect]);

  const fail = (message) => {
    setError(message);
    top.current?.scrollIntoView({ block: 'nearest' });
  };
  const toggle = (s) => {
    if (!selected.has(s._id) && selected.size >= MAX) return fail(`Bir görüşmeye en fazla ${MAX} öğrenci eklenebilir`);
    return setSelected((cur) => {
      const next = new Map(cur);
      next.has(s._id) ? next.delete(s._id) : next.set(s._id, pick(s));
      return next;
    });
  };
  const allSelected = matching.length > 0 && matching.every((s) => selected.has(s._id));
  const toggleAll = () => {
    const next = new Map(selected);
    matching.forEach((s) => (allSelected ? next.delete(s._id) : next.set(s._id, pick(s))));
    if (next.size > MAX) return fail(`Bir görüşmeye en fazla ${MAX} öğrenci eklenebilir. Filtreleri daraltın.`);
    return setSelected(next);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!info.date) return fail('Görüşme tarihini seçiniz.');
    if (!info.time) return fail('Görüşme saatini seçiniz.');
    if (!info.subject.trim()) return fail('Görüşme konusunu giriniz.');
    if (!selected.size) return fail('En az bir öğrenci seçiniz.');
    const at = fromCampusInput(`${info.date}T${info.time}`);
    const held = at <= new Date(); // geçmiş zaman: yapılmış görüşmenin kaydı
    const online = info.channel === 'online';
    if (online && !isHttpsUrl(info.meetingUrl)) return fail('Görüşme bağlantısı https:// ile başlamalı.');
    if (online && held && !info.summary.trim()) return fail('Yapılmış çevrim içi görüşme için görüşülen konuları yazınız.');
    setBusy(true);
    setError('');
    try {
      await api('/advising/meetings', { method: 'POST', body: { studentIds: [...selected.keys()], scheduledAt: at.toISOString(), status: held ? 'done' : undefined, title: info.subject.trim(), description: info.description.trim() || undefined,
        channel: info.channel, ...(online ? { platform: info.platform || undefined, meetingUrl: info.meetingUrl || undefined } : {}), ...(held && info.summary.trim() ? { summary: info.summary.trim() } : {}) } });
      return onSaved(held ? 'Görüşme “Yapıldı” olarak kaydedildi.' : 'Görüşme planlandı; öğrencilere bildirim gönderildi.');
    } catch (err) {
      setBusy(false);
      return fail(err.message);
    }
  };

  const typeText = (c) => (c === 'unknown' ? 'Belirtilmemiş' : label(dict?.students?.educationType, c));
  const enrollText = (c) => (c === 'unknown' ? 'Belirtilmemiş' : label(dict?.academic?.enrollmentStatus, c));
  const options = (key, format) => (data?.options[key] || []).map((c) => [String(c), format(c)]);
  const select = (key, title, list) => (
    <Field label={title}>
      <select className="input" value={filters[key]} onChange={(e) => change({ [key]: e.target.value })}>
        <option value="">Tümü</option>
        {list.map(([code, t]) => <option key={code} value={code}>{t}</option>)}
      </select>
    </Field>
  );
  const students = data?.students || [];
  const first = data ? (data.page - 1) * data.limit + 1 : 0;
  const filtered = Object.values(filters).some(Boolean) || text;
  const past = Boolean(info.date && info.time) && fromCampusInput(`${info.date}T${info.time}`) <= new Date();

  return (
    <Modal title="Yeni Görüşme Oluştur" subtitle="Yeni bir öğrenci görüşmesi planlayın." onClose={onClose} size="xl" keepOnBackdrop>
      <form onSubmit={submit} noValidate data-new-meeting>
        <div ref={top}><Alert onClose={() => setError('')}>{error}</Alert></div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section aria-labelledby="gorusme-bilgileri" className="min-w-0">
            <h3 id="gorusme-bilgileri" className="mb-3 text-base font-bold text-ink">1. Görüşme Bilgileri</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Tarih"><DateField placeholder="Görüşme tarihini seçiniz" value={info.date} onChange={(e) => setInfo({ ...info, date: e.target.value })} /></Field>
              <Field label="Saat">
                <select className="input" value={info.time} onChange={(e) => setInfo({ ...info, time: e.target.value })}>
                  <option value="">Görüşme saatini seçiniz</option>
                  {TIMES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </Field>
              {past && <Notice data-past-hint className="sm:col-span-2">Seçilen zaman geçmişte: görüşme <b>“Yapıldı”</b> olarak kaydedilir ve öğrencilere bildirim gönderilmez.</Notice>}
              <Field label="Görüşme şekli">
                <select className="input" value={info.channel} onChange={(e) => setInfo({ ...info, channel: e.target.value })}>
                  {Object.entries(dict?.advising?.meetingChannel || {}).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                </select>
              </Field>
              {info.channel === 'online' && <OnlineFields className="sm:col-span-2" value={info} onChange={(p) => setInfo({ ...info, ...p })} dict={dict} />}
              {past && info.channel === 'online' && (
                <div className="sm:col-span-2"><Field label="Görüşülen konular" hint="Yapılmış çevrim içi görüşmede zorunlu (Görüşme Formu)"><textarea className="input min-h-16" maxLength={2000} value={info.summary} onChange={(e) => setInfo({ ...info, summary: e.target.value })} /></Field></div>
              )}
              <div className="sm:col-span-2">
                <Field label="Konu"><Combo options={Object.values(dict?.advising?.meetingTopic || {})} maxLength={120} placeholder="Görüşme konusunu giriniz..." value={info.subject} onChange={(subject) => setInfo({ ...info, subject })} /></Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Açıklama" hint="Katılacak öğrenciler bu açıklamayı görür"><textarea className="input min-h-28" maxLength={2000} placeholder="Görüşmenin içeriği veya amacı hakkında açıklama yazınız..." value={info.description} onChange={(e) => setInfo({ ...info, description: e.target.value })} /></Field>
              </div>
            </div>
          </section>

          <section aria-labelledby="katilacak-ogrenciler" className="min-w-0 max-lg:border-t max-lg:border-line max-lg:pt-5">
            <h3 id="katilacak-ogrenciler" className="mb-2 text-base font-bold text-ink">2. Katılacak Öğrenciler</h3>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold text-ink">Öğrenci Seçimi</p>
              <span className="text-xs text-muted">Bir veya birden fazla</span>
            </div>
            <div className="relative">
              <Icon name="search" size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
              <input type="search" className="input pl-11" aria-label="Öğrenci ara" placeholder="Öğrenci adı, soyadı veya öğrenci no ile ara..." value={text} maxLength={100}
                onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />
            </div>

            <p className="mb-2 mt-3 text-sm font-bold text-ink">Filtreler</p>
            <div className="grid grid-cols-2 gap-3">
              {select('classYear', 'Sınıf', options('classYear', (c) => `${c}. Sınıf`))}
              {select('educationType', 'Öğretim Türü', options('educationType', typeText))}
              {select('enrollment', 'Kayıt Durumu', options('enrollment', enrollText))}
              {select('form', 'Bilgi Formu', Object.entries(dict?.students?.formStatus || {}))}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted">Filtrelere uyan öğrenciler listelenir.</span>
              <button type="button" className="cursor-pointer text-xs font-bold text-ink underline disabled:cursor-default disabled:text-muted disabled:no-underline" disabled={!filtered} onClick={() => { setText(''); change(EMPTY); }}>Filtreleri Temizle</button>
            </div>

            <div className="mb-1 mt-3 flex items-center justify-between gap-2">
              <p className="text-sm font-bold text-ink">Öğrenci Listesi</p>
              {data && <span className="text-xs text-muted" data-list-count aria-live="polite">{formatCount(data.matched)} öğrenci</span>}
            </div>
            <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm font-semibold text-ink">
              <input type="checkbox" className="h-[1.15rem] w-[1.15rem] accent-su-navy" checked={allSelected} disabled={!matching.length} onChange={toggleAll} data-select-filtered />
              {filtered ? 'Filtreye Uyan Tüm Öğrencileri Seç' : 'Tümünü Seç'} ({formatCount(matching.length)})
            </label>
            {!data ? <div className="px-3"><Spinner /></div> : !students.length ? <p className="rounded-2xl border border-line px-4 py-6 text-center text-sm text-muted">Filtrelere uyan öğrenci yok.</p> : (
              <ul className="space-y-2">
                {students.map((s) => (
                  <li key={s._id}>
                    <label className={`flex cursor-pointer items-center gap-3 rounded-2xl border border-line px-3 py-2 ${selected.has(s._id) ? 'bg-tint' : 'bg-surface hover:bg-soft'}`}>
                      <input type="checkbox" className="h-[1.15rem] w-[1.15rem] accent-su-navy" checked={selected.has(s._id)} onChange={() => toggle(s)} data-pick={s._id} />
                      <Avatar userId={s._id} name={s.name} size="md" />
                      <span className="min-w-0">
                        <span className="block font-bold text-ink">{s.name}</span>
                        <span className="block text-xs text-muted">{[s.studentNo, s.classYear && `${s.classYear}. Sınıf`].filter(Boolean).join(' · ')}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {data?.matched > 0 && (
              <nav aria-label="Öğrenci sayfaları" className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="text-muted" data-list-range>{formatCount(first)}–{formatCount(first + students.length - 1)} / {formatCount(data.matched)} öğrenci</span>
                {data.pages > 1 && (
                  <div className="flex items-center gap-1">
                    <button type="button" className="btn-ghost btn-sm" aria-label="Önceki sayfa" disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}><Icon name="chevron" size={14} className="rotate-180" /></button>
                    <PageNumbers pages={pageList(data.page, data.pages)} page={data.page} onPage={setPage} />
                    <button type="button" className="btn-ghost btn-sm" aria-label="Sonraki sayfa" disabled={data.page >= data.pages} onClick={() => setPage(data.page + 1)}><Icon name="chevron" size={14} /></button>
                  </div>
                )}
              </nav>
            )}

            <div className="mt-3 rounded-2xl bg-soft p-3" role="group" aria-label="Seçilen Öğrenciler">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-sm font-bold text-ink">Seçilen Öğrenciler</p>
                <span className="text-sm font-bold tabular-nums text-ink" data-chosen-count aria-live="polite">{formatCount(selected.size)} Öğrenci</span>
              </div>
              {!selected.size ? <p className="text-sm text-muted">Henüz öğrenci seçilmedi. Seçtiğiniz öğrenciler burada listelenecektir.</p> : (
                <ul className="flex max-h-36 flex-wrap gap-2 overflow-y-auto">
                  {[...selected.values()].map((s) => (
                    <li key={s._id}>
                      <button type="button" className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-outline bg-surface px-3 py-1 text-xs font-bold text-ink hover:bg-urgent-bg" aria-label={`${s.name} seçimden çıkar`} onClick={() => toggle(s)}>
                        {s.name} <span className="font-normal tabular-nums text-muted">{s.studentNo}</span> <Icon name="x" size={12} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>

        {/* Düğmeler pencerenin altında sabit kalır */}
        <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 mt-5 flex justify-end gap-2 bg-soft px-5 py-3">
          <button type="button" className="btn-ghost" onClick={onClose}>İptal</button>
          <button type="submit" className="btn-primary" disabled={busy}><Icon name="calendar" size={17} /> {busy ? 'Oluşturuluyor…' : 'Görüşme Oluştur'}</button>
        </div>
      </form>
    </Modal>
  );
}
