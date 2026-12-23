import React from 'react';
import { useDocumentMeta } from '../hooks/useDocumentMeta.ts';

export const HelpPage: React.FC = () => {
  useDocumentMeta('Help & Security — Quick Link', 'Learn how Quick Link secures WebRTC P2P and AES-256-GCM encrypted relay transfers.');
  return (
  <div className="space-y-8 max-w-3xl">
    <div className="border-b border-[#111110] dark:border-[#F2F1EC] pb-5">
      <h1 className="text-3xl sm:text-4xl font-bold">Help &amp; Security</h1>
      <p className="mt-1 text-sm text-[#5A5852] dark:text-[#9A988F]">How Quick Link protects your transfers and privacy.</p>
    </div>

    {[
      ['Zero-account rooms', 'Every pairing session creates a temporary UUID room, a 6-character code, and a hashed pairing secret that expire automatically.'],
      ['Direct WebRTC P2P', 'Files, media, text, and links move directly between browsers over DTLS-encrypted RTCDataChannel using 64 KB QSYN v1 frames.'],
      ['AES-256-GCM relay fallback', 'When strict firewalls block direct P2P, files are uploaded only after the recipient accepts and encrypted client-side with a fresh AES-256-GCM key. Fallback control messages and keys are wrapped via an ephemeral ECDH P-256 shared secret, and relay blobs are deleted immediately after one-time delivery or TTL expiry.'],
      ['SHA-256 integrity verification', 'Every received file and text payload is hashed and verified before being marked completed.'],
      ['Metadata-only local history', 'IndexedDB stores transfer metadata only—never file contents, text snippets, or URLs. Session tokens stay strictly in memory.'],
    ].map(([title, body]) => (
      <section key={title} className="space-y-1.5 border-b border-[#D6D3CB] dark:border-[#2D2C27] pb-5">
        <h2 className="font-semibold text-lg">{title}</h2>
        <p className="text-sm text-[#5A5852] dark:text-[#9A988F] leading-relaxed">{body}</p>
      </section>
    ))}
  </div>
  );
};
