import { cardUrl } from '../config/qr';
import type { qrEnvironment } from '../config/qr';

type Environment = ReturnType<typeof qrEnvironment>;
export type ExportFormat = 'png' | 'svg' | 'pdf' | 'png.zip' | 'svg.zip';
const options = { margin: 4, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } } as const;

export async function qrImage(url: string, width = 240) {
  const { default: QRCode } = await import('qrcode');
  return QRCode.toDataURL(url, { ...options, width });
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function exportCards(ids: string[], environment: Environment, format: ExportFormat, batchId?: string) {
  if (!environment.base || !ids.length || ids.length > 100) throw new Error('qr_unavailable');
  const cards = ids.map((id) => {
    const url = cardUrl(id, environment);
    if (!url) throw new Error('qr_unavailable');
    return { id, url };
  });
  const { default: QRCode } = await import('qrcode');
  const suffix = environment.key === 'production' ? '' : `-${environment.key}`;
  const filename = `savi-${cards.length === 1 && !batchId ? cards[0]!.id : batchId ?? 'cards'}${suffix}`;

  if (format === 'pdf') {
    const { jsPDF } = await import('jspdf');
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
    const label = environment.key === 'local' ? 'SAVI - LOCAL TEST'
      : environment.key === 'development' ? 'SAVI - DEVELOPMENT' : 'SAVI';
    cards.forEach(({ id, url }, index) => {
      const slot = index % 12;
      if (slot === 0) {
        if (index > 0) pdf.addPage();
        pdf.setFontSize(12);
        pdf.text(label, 15, 14);
        pdf.setFontSize(8);
      }
      const code = QRCode.create(url, options).modules;
      const x = 15 + (slot % 3) * 61;
      const y = 22 + Math.floor(slot / 3) * 64;
      const step = 48 / (code.size + options.margin * 2);
      pdf.setFillColor('#ffffff');
      pdf.rect(x, y, 48, 48, 'F');
      pdf.setFillColor('#000000');
      for (let row = 0; row < code.size; row++) {
        for (let column = 0; column < code.size; column++) {
          if (code.get(row, column)) pdf.rect(x + (column + 4) * step, y + (row + 4) * step, step, step, 'F');
        }
      }
      pdf.text(id, x + 24, y + 52, { align: 'center' });
    });
    download(pdf.output('blob'), filename + '.pdf');
    return;
  }

  const svg = format.startsWith('svg');
  async function image(url: string) {
    if (svg) return new Blob([await QRCode.toString(url, { ...options, type: 'svg' })], { type: 'image/svg+xml' });
    const canvas = await QRCode.toCanvas(url, { ...options, scale: 24 });
    return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('png_export_failed'));
    }));
  }

  if (format.endsWith('.zip')) {
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    for (const card of cards) {
      const file = await image(card.url);
      zip.file(`savi-${card.id}${suffix}.${svg ? 'svg' : 'png'}`, await file.arrayBuffer());
    }
    download(await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }), filename + '.zip');
    return;
  }
  if (cards.length !== 1) throw new Error('individual_export_required');
  download(await image(cards[0]!.url), filename + '.' + format);
}
