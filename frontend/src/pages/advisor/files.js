// Oturum başlığı gerektiren dosyalar (PDF, Excel) bağlantıyla değil, bu yardımcılarla alınır
import { tokenStore } from '../../api/client';

export async function fetchFile(path, body) {
  const res = await fetch(`/api${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${tokenStore.get()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => {
    throw new Error('Sunucuya ulaşılamıyor.');
  });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.message || 'Dosya alınamadı');
  const name = res.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] || 'dosya';
  return { blob: await res.blob(), name, headers: res.headers };
}

export function saveFile({ blob, name }) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Önizleme açmadan yazdırma: PDF görünmeyen bir çerçeveye yüklenir ve tarayıcının yazdırma penceresi açılır
export function printFile({ blob }) {
  document.querySelector('iframe[data-print]')?.remove();
  const url = URL.createObjectURL(blob);
  const frame = document.createElement('iframe');
  frame.dataset.print = 'true';
  frame.title = 'Yazdırılacak form';
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0';
  frame.onload = () => {
    // PDF görüntüleyicinin hazır olması için kısa bir bekleme
    setTimeout(() => {
      try {
        frame.contentWindow.focus();
        frame.contentWindow.print();
      } catch {
        // Tarayıcı gömülü yazdırmaya izin vermezse form yeni sekmede açılır
        window.open(url, '_blank', 'noopener');
      }
    }, 300);
  };
  frame.src = url;
  document.body.appendChild(frame);
}
