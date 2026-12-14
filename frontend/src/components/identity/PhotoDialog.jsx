// Hesap kimliği ve profil fotoğrafı: seçme ya da kamerayla çekme (Adım 48), kare kırpma (sürükle + yakınlaştır),
// önizleme, kaydetme, kaldırma. Kamera: tarayıcı destekliyorsa pencerede canlı görüntü ("Çek"); desteklemiyorsa
// (eski tarayıcı, güvenli olmayan bağlantı) telefonun kamera uygulaması açılır. Görüntü cihazdan çıkmaz, yalnızca
// kırpılıp kaydedilen fotoğraf gönderilir.
// Tarayıcı üç boyutta yeniden kodlar (konum bilgisi gibi üst veriler taşınmaz); sunucu ayrıca denetler.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api/client';
import { ROLE_LABEL, useAuth } from '../../context/AuthContext';
import { Alert, ConfirmDialog, Modal } from '../ui';
import Icon from '../icons';
import Avatar from './Avatar';
import { request, setVersion, subscribe, versionOf } from './photoStore';
import { KvkkFormNote } from '../kvkk';

const VIEW = 288; // önizleme kenarı (piksel)
const OUTPUT = { sm: [96, 0.86], md: [256, 0.86], lg: [512, 0.84] };
const MAX_INPUT = 10 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

// Görselin önizleme karesine göre çizim konumu
function frame(image, crop, side) {
  const scale = (side / Math.min(image.width, image.height)) * crop.zoom;
  const w = image.width * scale;
  const h = image.height * scale;
  return { x: (side - w) / 2 + crop.x * side, y: (side - h) / 2 + crop.y * side, w, h };
}

function limit(image, crop) {
  const base = Math.min(image.width, image.height);
  const mx = ((image.width / base) * crop.zoom - 1) / 2;
  const my = ((image.height / base) * crop.zoom - 1) / 2;
  return { zoom: crop.zoom, x: clamp(crop.x, -mx, mx), y: clamp(crop.y, -my, my) };
}

function draw(canvas, image, crop) {
  const ctx = canvas.getContext('2d');
  const side = canvas.width;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, side, side);
  const f = frame(image, crop, side);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, f.x, f.y, f.w, f.h);
}

const encode = (image, crop, side, quality) => new Promise((resolve, reject) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  draw(canvas, image, crop);
  canvas.toBlob((blob) => {
    if (!blob) return reject(new Error('Görsel işlenemedi'));
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  }, 'image/jpeg', quality);
});

const canStream = () => typeof window !== 'undefined' && window.isSecureContext && Boolean(navigator.mediaDevices?.getUserMedia);

// Canlı kamera görüntüsü ve "Çek". Kapanınca kamera hemen kapatılır.
function CameraView({ onShot, onCancel, onFail }) {
  const video = useRef(null);
  const stream = useRef(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false })
      .then((s) => {
        if (!live) { s.getTracks().forEach((t) => t.stop()); return; }
        stream.current = s;
        video.current.srcObject = s;
        return video.current.play().then(() => setReady(true));
      })
      .catch((e) => { if (live) onFail(e?.name === 'NotAllowedError' ? 'Kamera izni verilmedi. Tarayıcı ayarlarından izin verebilir ya da hazır bir fotoğraf seçebilirsiniz.' : 'Kamera açılamadı. Hazır bir fotoğraf seçebilirsiniz.'); });
    return () => { live = false; stream.current?.getTracks().forEach((t) => t.stop()); };
  }, [onFail]);
  const shoot = async () => {
    const v = video.current;
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    stream.current?.getTracks().forEach((t) => t.stop());
    onShot(await createImageBitmap(c));
  };
  return (
    <div className="space-y-3" data-camera>
      <div className="relative mx-auto overflow-hidden rounded-2xl border border-line bg-ink" style={{ width: VIEW, height: VIEW }}>
        {/* Ön kamerada ayna görüntüsü; çekilen fotoğraf aynalanmaz */}
        <video ref={video} playsInline muted aria-label="Kamera görüntüsü" className="h-full w-full -scale-x-100 object-cover" />
        <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgba(15,23,42,0.45)] ring-2 ring-white" aria-hidden="true" />
        {!ready && <p className="absolute inset-0 flex items-center justify-center text-sm font-bold text-white">Kamera açılıyor…</p>}
      </div>
      <p className="text-center text-xs text-muted">Yüzünüzü dairenin ortasına getirin, iyi ışıkta düz bakın.</p>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onCancel}>Vazgeç</button>
        <button type="button" className="btn-primary" disabled={!ready} onClick={shoot} data-shoot><Icon name="camera" size={16} /> Çek</button>
      </div>
    </div>
  );
}

export default function PhotoDialog({ onClose, camera: startCamera = false }) {
  const { user } = useAuth();
  const [image, setImage] = useState(null);
  const [crop, setCrop] = useState({ zoom: 1, x: 0, y: 0 });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  // Kamera: 'live' (pencerede canlı görüntü), çekilen fotoğrafta "Yeniden çek" için kaynak bilgisi
  const [camera, setCamera] = useState(false);
  const [shot, setShot] = useState(false);
  const capture = useRef(null);
  const [, setTick] = useState(0);
  const canvas = useRef(null);
  const drag = useRef(null);
  useEffect(() => subscribe(() => setTick((t) => t + 1)), []);
  useEffect(() => request(String(user._id)), [user._id]);
  const has = Boolean(versionOf(String(user._id)));

  useEffect(() => {
    if (image && canvas.current) draw(canvas.current, image, crop);
  }, [image, crop]);

  const pick = async (file) => {
    setError('');
    setMessage('');
    if (!file) return;
    if (!TYPES.includes(file.type)) return setError('Yalnızca JPEG, PNG veya WebP görsel seçebilirsiniz.');
    if (file.size > MAX_INPUT) return setError('Görsel en fazla 10 MB olabilir.');
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      if (Math.min(bitmap.width, bitmap.height) < 128) return setError('Görsel çok küçük; en az 128 × 128 piksel olmalı.');
      setImage(bitmap);
      setCrop({ zoom: 1, x: 0, y: 0 });
    } catch {
      setError('Görsel açılamadı. Farklı bir dosya deneyin.');
    }
  };

  const openCamera = () => {
    setError('');
    setMessage('');
    if (canStream()) setCamera(true);
    else capture.current?.click();
  };
  useEffect(() => { if (startCamera) openCamera(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const onShot = (bitmap) => {
    setCamera(false);
    setShot(true);
    setImage(bitmap);
    setCrop({ zoom: 1, x: 0, y: 0 });
  };
  const cameraFail = useCallback((text) => { setCamera(false); setError(text); }, []);

  const move = useCallback((dx, dy) => setCrop((c) => (image ? limit(image, { ...c, x: c.x + dx, y: c.y + dy }) : c)), [image]);
  const onKey = (e) => {
    const step = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key];
    if (!step) return;
    e.preventDefault();
    move(...step);
  };

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const body = Object.fromEntries(await Promise.all(Object.entries(OUTPUT).map(async ([k, [side, q]]) => [k, await encode(image, crop, side, q)])));
      const r = await api('/photos/me', { method: 'PUT', body });
      setVersion(String(user._id), r.photo.version);
      setImage(null);
      setShot(false);
      setMessage('Profil fotoğrafınız güncellendi.');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setError('');
    try {
      await api('/photos/me/remove', { method: 'POST' });
      setVersion(String(user._id), null);
      setMessage('Profil fotoğrafınız kaldırıldı.');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  };

  const unit = [user.faculty?.name, user.department?.name].filter(Boolean).join(' · ');
  return (
    <Modal title="Profil fotoğrafı" onClose={onClose}>
      <div className="mb-3"><KvkkFormNote>Fotoğrafınız kişisel veridir; isteğe bağlıdır ve istediğiniz zaman kaldırabilirsiniz.</KvkkFormNote></div>
      <div className="mb-4 flex items-center gap-4">
        <Avatar userId={user._id} name={user.name} size="xl" alt={`${user.name} profil fotoğrafı`} />
        <div className="min-w-0">
          <p className="text-lg font-bold text-ink">{user.name}</p>
          <p className="text-sm text-muted">{user.assignment?.label || ROLE_LABEL[user.role]}{user.studentNo ? ` · ${user.studentNo}` : ''}</p>
          {unit && <p className="text-xs text-muted">{unit}</p>}
          <p className="truncate text-xs text-muted">{user.email}</p>
        </div>
      </div>
      <Alert onClose={() => setError('')}>{error}</Alert>
      <Alert kind="success" onClose={() => setMessage('')}>{message}</Alert>
      {/* Canlı görüntü desteklenmezse telefonun kamera uygulaması */}
      <input ref={capture} type="file" accept="image/*" capture="user" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => { setShot(true); pick(e.target.files[0]); e.target.value = ''; }} />
      {camera ? <CameraView onShot={onShot} onCancel={() => setCamera(false)} onFail={cameraFail} /> : image ? (
        <div className="space-y-3">
          <div className="relative mx-auto overflow-hidden rounded-2xl border border-line" style={{ width: VIEW, height: VIEW }}>
            <canvas ref={canvas} width={VIEW} height={VIEW} tabIndex={0} role="img" data-testid="kirpma"
              aria-label="Kırpma önizlemesi. Fotoğrafı sürükleyin veya ok tuşlarıyla kaydırın."
              className="cursor-move touch-none outline-offset-[-3px]"
              onKeyDown={onKey}
              onPointerDown={(e) => { drag.current = [e.clientX, e.clientY]; e.currentTarget.setPointerCapture(e.pointerId); }}
              onPointerMove={(e) => { if (!drag.current) return; const [x, y] = drag.current; drag.current = [e.clientX, e.clientY]; move((e.clientX - x) / VIEW, (e.clientY - y) / VIEW); }}
              onPointerUp={() => { drag.current = null; }} />
            {/* Dairesel görünümün sınırı */}
            <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgba(15,23,42,0.45)] ring-2 ring-white" aria-hidden="true" />
          </div>
          <label className="flex items-center gap-3 text-sm text-ink">
            Yakınlaştır
            <input type="range" min="1" max="4" step="0.05" value={crop.zoom} className="flex-1 accent-su-navy" onChange={(e) => setCrop((c) => limit(image, { ...c, zoom: Number(e.target.value) }))} />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" disabled={busy} onClick={() => { setImage(null); setShot(false); }}>Vazgeç</button>
            {shot && <button type="button" className="btn-ghost" disabled={busy} onClick={() => { setImage(null); openCamera(); }}><Icon name="camera" size={16} /> Yeniden çek</button>}
            <button type="button" className="btn-primary" disabled={busy} onClick={save}><Icon name="check" size={16} /> {busy ? 'Kaydediliyor…' : 'Fotoğrafı kaydet'}</button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <label className="btn-primary w-full">
            <Icon name="file" size={16} /> {has ? 'Fotoğrafı değiştir' : 'Fotoğraf yükle'}
            <input type="file" accept={TYPES.join(',')} className="sr-only" data-testid="foto-sec" onChange={(e) => { setShot(false); pick(e.target.files[0]); e.target.value = ''; }} />
          </label>
          <button type="button" className="btn-ghost w-full" onClick={openCamera} data-open-camera><Icon name="camera" size={16} /> Fotoğraf çek</button>
          {has && <button type="button" className="btn-danger w-full" disabled={busy} onClick={() => setConfirm(true)}><Icon name="trash" size={17} /> Fotoğrafı kaldır</button>}
          <p className="text-xs leading-relaxed text-muted">
            JPEG, PNG veya WebP · en fazla 10 MB. Kendinize ait, yüzünüzün net göründüğü bir fotoğraf kullanın. Fotoğrafınızı siz,
            {user.role === 'ogrenci' ? ' danışmanınız, takım arkadaşlarınız ve yetkili yöneticiler' : user.role === 'danisman' ? ' danışmanlığınızdaki öğrenciler ve yetkili yöneticiler' : ' yetkili yöneticiler ve size bağlı bildirimleri alan kullanıcılar'} görebilir.
          </p>
        </div>
      )}
      {confirm && <ConfirmDialog title="Fotoğrafı kaldır" message="Profil fotoğrafınız kaldırılacak ve adınızın baş harfleri gösterilecek." confirmLabel="Kaldır" danger onConfirm={remove} onClose={() => setConfirm(false)} />}
    </Modal>
  );
}
