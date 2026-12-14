// Dönem Arşivi (Adım 53): bir dönemin bölümdeki kayıtları, salt okunur. Görüşmeler (satıra tıklayınca görüşmenin
// tamamı — Adım 57), Belgeler (yalnızca türe göre sayılar; belgeler danışmana özeldir), Mezunlar.
// Her sekme Excel'e alınır.
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client';
import { Alert, EmptyState, Spinner } from '../../components/ui';
import Icon from '../../components/icons';
import { Pager, formatCount } from '../../components/enterprise';
import { campusDate, campusTime } from '../advisor/campus';
import { fetchFile, saveFile } from '../advisor/files';
import { gpaEcts } from '../../utils/academic';
import AdminMeetingDialog from '../../components/AdminMeetingDialog';

const TABS = [['meetings', 'Görüşmeler'], ['documents', 'Belgeler'], ['graduates', 'Mezunlar']];
const tr = (ymd) => (ymd ? ymd.split('-').reverse().join('.') : '—');
const STATUS = { active: 'Etkin', closed: 'Kapandı' };

function Table({ head, children, label }) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="group" aria-label={label}>
      <table className="w-full max-md:block md:min-w-[44rem]">
        <thead className="max-md:hidden"><tr>{head.map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
        <tbody className="max-md:block">{children}</tbody>
      </table>
    </div>
  );
}
const tdc = 'td max-md:block max-md:border-0 max-md:p-0 max-md:text-xs';
const trc = 'max-md:block max-md:border-t max-md:border-line max-md:px-4 max-md:py-3';

export default function TermArchive() {
  const { id } = useParams();
  const [tab, setTab] = useState('meetings');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(null);
  const load = useCallback(() => {
    setData((d) => (d && d.tab === tab ? d : null));
    return api(`/admin/terms/${id}/archive?tab=${tab}${page > 1 ? `&page=${page}` : ''}`).then(setData).catch((e) => setError(e.message));
  }, [id, tab, page]);
  useEffect(() => { load(); }, [load]);
  const download = async () => {
    setBusy(true);
    setError('');
    try {
      saveFile(await fetchFile(`/admin/terms/${id}/archive.xlsx?tab=${tab}`));
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };
  const t = data?.term;
  const s = data?.summary;

  return (
    <div className="mx-auto max-w-5xl">
      <Link to="/admin/donemler" className="mb-2 inline-flex items-center gap-1 text-sm font-bold text-ink underline">← Dönemler</Link>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1>{t ? `${t.name} — Dönem Arşivi` : 'Dönem Arşivi'}</h1>
          {t && <h2 className="text-xl font-extrabold text-ink" data-archive-title>{t.name} <span className="font-sans text-sm font-bold text-muted">· Dönem Arşivi</span></h2>}
          {t && <p className="text-sm text-muted">{tr(t.start)} – {tr(t.end)} · {STATUS[t.status]}{t.status === 'closed' ? ' · kayıtlar değiştirilemez' : ''}. Bölümünüzün öğrencileri; salt okunur.</p>}
        </div>
        <button type="button" className="btn-ghost btn-sm" disabled={busy || !data} onClick={download} data-archive-excel><Icon name="xls" size={16} /> Excel'e Aktar</button>
      </div>
      <Alert onClose={() => setError('')}>{error}</Alert>
      {s && (
        <dl className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4" data-archive-summary>
          {[['Görüşme', s.meetings, `${formatCount(s.meetingsDone)} yapıldı`], ['Bilgi Formu', s.forms, 'gönderildi'], ['Belge', s.documents, 'gönderildi'], ['Mezun', s.graduates, 'bu dönem']].map(([k, v, note]) => (
            <div key={k} className="card p-3">
              <dt className="text-xs text-muted">{k}</dt>
              <dd className="font-display text-2xl font-extrabold tabular-nums text-ink">{formatCount(v)}</dd>
              <dd className="text-xs text-muted">{note}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="mb-3 flex flex-wrap gap-2" role="tablist" aria-label="Dönem kayıtları">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'btn-primary btn-sm' : 'btn-ghost btn-sm'} onClick={() => { setTab(k); setPage(1); }}>{label}</button>
        ))}
      </div>
      <section className="card overflow-hidden" role="tabpanel" aria-label={TABS.find(([k]) => k === tab)[1]} data-archive-tab={tab}>
        {tab !== 'graduates' && <p className="px-4 pt-3 text-xs text-muted">{tab === 'meetings' ? 'Görüşmenin tamamını (konuşulanlar, kararlar, danışman notu) görmek için tarihe tıklayın. Açtığınız görüşmeler denetim kaydına yazılır.' : 'Belgeleri yalnızca danışman görür; burada yalnızca belge türüne göre sayılar vardır.'}</p>}
        {!data || data.tab !== tab ? (error ? null : <div className="px-5"><Spinner /></div>) : !data.rows.length ? (
          <EmptyState icon="history" title="Kayıt yok">Bu dönemde bölümünüz için kayıt bulunmuyor.</EmptyState>
        ) : tab === 'meetings' ? (
          <>
            <Table head={['Tarih', 'Danışman', 'Öğrenciler', 'Konu', 'Şekil', 'Durum']} label="Görüşmeler">
              {data.rows.map((m) => (
                <tr key={m._id} className={trc} data-archive-row>
                  <td className={tdc}><button type="button" className="cursor-pointer text-left underline-offset-2 hover:underline" onClick={() => setOpen(m._id)} data-open-meeting><b className="text-ink">{campusDate(m.at)}</b> <span className="text-muted">{campusTime(m.at)}</span>{m.title && <span className="block text-xs text-body">{m.title}</span>}</button></td>
                  <td className={tdc}>{m.advisor}</td>
                  <td className={tdc}>{m.students.length > 3 ? `${m.students.slice(0, 3).map((x) => x.name).join(', ')} +${m.students.length - 3}` : m.students.map((x) => x.name).join(', ')}</td>
                  <td className={tdc}>{m.topic}</td>
                  <td className={tdc}>{m.channel}</td>
                  <td className={tdc}>{m.status}</td>
                </tr>
              ))}
            </Table>
            {data.pages > 1 && <Pager page={data.page} pages={data.pages} total={data.total} limit={50} onPage={setPage} unit="görüşme" />}
          </>
        ) : tab === 'documents' ? (
          <>
            <Table head={['Belge türü', 'Toplam', 'Bekliyor', 'İncelendi', 'Onaylandı', 'Reddedildi']} label="Belgeler">
              {data.rows.map((d) => (
                <tr key={d.category} className={trc} data-archive-row>
                  <td className={tdc}><b className="text-ink">{d.category}</b></td>
                  {['total', 'pending', 'reviewed', 'approved', 'rejected'].map((k) => <td key={k} className={`${tdc} tabular-nums`}><span className="md:hidden text-muted">{({ total: 'Toplam', pending: 'Bekliyor', reviewed: 'İncelendi', approved: 'Onaylandı', rejected: 'Reddedildi' })[k]}: </span>{formatCount(d[k])}</td>)}
                </tr>
              ))}
            </Table>
          </>
        ) : (
          <Table head={['Mezun', 'Danışman', 'GANO · AKTS', 'Mezuniyet']} label="Mezunlar">
            {data.rows.map((g) => (
              <tr key={g._id} className={trc} data-archive-row>
                <td className={tdc}><b className="text-ink">{g.name}</b> <span className="text-muted">{g.studentNo}</span></td>
                <td className={tdc}>{g.advisor || '—'}</td>
                <td className={tdc}>{gpaEcts(g.gpa, g.ects) || '—'}</td>
                <td className={tdc}>{campusDate(g.graduatedAt)}</td>
              </tr>
            ))}
          </Table>
        )}
      </section>
      {open && <AdminMeetingDialog id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
