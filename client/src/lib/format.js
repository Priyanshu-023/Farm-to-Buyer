import i18n from './i18n';

export const rs = (n) => (n === null || n === undefined ? '—' : `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`);
export const kg = (n) => `${Number(n).toLocaleString('en-IN')} kg`;

export function fmtDate(s) {
  if (!s) return '';
  const d = new Date(s.length === 10 ? `${s}T00:00:00` : s);
  return d.toLocaleDateString(i18n.language === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short' });
}

export function timeAgo(s) {
  const mins = Math.round((Date.now() - new Date(s).getTime()) / 60000);
  const hi = i18n.language === 'hi';
  if (mins < 1) return hi ? 'अभी' : 'just now';
  if (mins < 60) return hi ? `${mins} मिनट पहले` : `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return hi ? `${h} घंटे पहले` : `${h} h ago`;
  const d = Math.round(h / 24);
  return hi ? `${d} दिन पहले` : `${d} d ago`;
}

export const todayStr = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
};

// Compress a photo to a small JPEG blob before upload (NFR3: low bandwidth).
export function compressImage(file, maxSide = 1200, quality = 0.75) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not compress this image'))), 'image/jpeg', quality);
    };
    img.onerror = () => reject(new Error('Could not read this image'));
    img.src = url;
  });
}
