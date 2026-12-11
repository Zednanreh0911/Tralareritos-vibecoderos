import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, ExternalLink, Printer } from 'lucide-react';
import Modal from '../Modal.jsx';
import Notice from '../Notice.jsx';
import { catalogUrl, isLocalOnly } from '../../utils/catalogUrl.js';

const QR_OPTIONS = { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0b1a33', light: '#ffffff' } };

const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// QR del catálogo público de un stand, para mostrar en pantalla o imprimir como cartel.
export default function StandQrModal({ stand, onClose }) {
  const url = catalogUrl(stand.slug);
  const [svg, setSvg] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    QRCode.toString(url, QR_OPTIONS).then((s) => alive && setSvg(s));
    return () => {
      alive = false;
    };
  }, [url]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* sin permiso de portapapeles: el enlace queda visible para copiarlo a mano */
    }
  }

  // Cartel en una ventana aparte: no depende del diseño de la app al imprimir
  function print() {
    const w = window.open('', '_blank', 'width=600,height=800');
    if (!w) return;
    w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>QR ${escapeHtml(stand.name)}</title>
      <style>
        body{font-family:system-ui,sans-serif;color:#0b1a33;text-align:center;margin:0;padding:40px}
        h1{font-size:36px;margin:0 0 8px;text-transform:uppercase}
        p{font-size:20px;margin:0 0 24px}
        .qr{width:420px;margin:0 auto 20px}
        .qr svg{width:100%;height:auto}
        small{font-size:14px;color:#5b6b85;word-break:break-all}
      </style></head><body>
      <h1>${escapeHtml(stand.name)}</h1>
      <p>Escanea y mira los precios en $ y Bs con la tasa del día</p>
      <div class="qr">${svg}</div>
      <small>${escapeHtml(url)}</small>
      <script>window.onload=()=>{window.print()}</script>
      </body></html>`);
    w.document.close();
  }

  return (
    <Modal open onClose={onClose} title="QR del catálogo" size="sm">
      <div className="grid gap-4 text-center">
        <div>
          <p className="font-display text-xl uppercase">{stand.name}</p>
          <p className="text-sm text-muted">Los compradores ven tus productos con el precio en $ y en Bs de la tasa del día.</p>
        </div>
        <div
          className="mx-auto aspect-square w-64 rounded-brand-md border-2 border-ink bg-white p-2 [&_svg]:h-full [&_svg]:w-full"
          role="img"
          aria-label={`Código QR del catálogo de ${stand.name}`}
          // SVG generado localmente por la librería qrcode a partir de la URL
          dangerouslySetInnerHTML={{ __html: svg }}
        />
        <p className="break-all rounded-brand-sm bg-paper px-3 py-2 text-sm font-semibold">{url}</p>

        {isLocalOnly(url) && (
          <Notice type="warn" className="text-left">
            Este enlace usa <strong>localhost</strong>: un teléfono no podrá abrirlo. Abre la app con la IP de la
            red (ej. http://192.168.1.20:5173) o configura <code>VITE_PUBLIC_URL</code>.
          </Notice>
        )}

        <div className="grid grid-cols-3 gap-2">
          <button type="button" className="btn btn-ghost px-2 text-sm" onClick={copy}>
            {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Copiado' : 'Copiar'}
          </button>
          <a className="btn btn-ghost px-2 text-sm" href={url} target="_blank" rel="noreferrer">
            <ExternalLink size={16} /> Abrir
          </a>
          <button type="button" className="btn btn-primary px-2 text-sm" onClick={print} disabled={!svg}>
            <Printer size={16} /> Imprimir
          </button>
        </div>
      </div>
    </Modal>
  );
}
