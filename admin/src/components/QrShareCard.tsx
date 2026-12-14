import { QRCodeCanvas } from 'qrcode.react';
import { useRef, useState } from 'react';

interface QrShareCardProps {
  businessName: string;
  businessType: string;
  businessCode: string;
  botUsername: string | null;
}

export function QrShareCard({
  businessName,
  businessType,
  businessCode,
  botUsername,
}: QrShareCardProps) {
  const [copied, setCopied] = useState(false);
  const qrWrapperRef = useRef<HTMLDivElement>(null);

  const botLink = botUsername
    ? `https://t.me/${botUsername}?start=${businessCode}`
    : `?start=${businessCode}`;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(botLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function handleDownloadPng() {
    const canvas = qrWrapperRef.current?.querySelector('canvas');
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${businessCode}-qr.png`;
    anchor.click();
  }

  return (
    <div className="card qr-card">
      <div className="qr-card-header">
        <div>
          <h3>Telegram Booking Link & QR</h3>
          <p className="muted small">
            Share on Instagram bio or print this QR code for walk-in clients.
          </p>
        </div>
        <span className="pill">{businessType}</span>
      </div>

      <div className="qr-stage" ref={qrWrapperRef}>
        <div className="qr-frame">
          <QRCodeCanvas
            value={botLink}
            size={196}
            bgColor="#ffffff"
            fgColor="#0f172a"
            level="M"
            marginSize={2}
          />
          <div className="qr-caption">
            <strong>{businessName}</strong>
            <span>Scan to book online</span>
          </div>
        </div>
      </div>

      <div className="link-box">
        <code>{botLink}</code>
      </div>

      <div className="row-gap">
        <button type="button" className="btn btn-primary" onClick={() => void handleCopy()}>
          {copied ? 'Copied!' : 'Copy Link'}
        </button>
        <button type="button" className="btn btn-secondary" onClick={handleDownloadPng}>
          Download QR PNG
        </button>
      </div>
    </div>
  );
}
