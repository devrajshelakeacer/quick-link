import React from 'react';

const FAQS = [
  {
    q: 'Do I need an account or native app?',
    a: 'No. Quick Sync works straight in any modern browser. Install it as a PWA only if you want a standalone home-screen or desktop window.',
  },
  {
    q: 'How are files protected during cloud relay fallback?',
    a: 'Your browser encrypts the payload using a fresh AES-256-GCM key before upload. The key travels exclusively over the authenticated peer channel—never stored with the relay blob—and ciphertext is deleted after verified download or TTL expiry.',
  },
  {
    q: 'Why did my transfer switch from P2P to Encrypted Relay?',
    a: 'Some cellular carriers, office Wi-Fi networks, and symmetric NATs block direct UDP hole-punching. Leaving Transport on Auto lets encrypted relay complete the transfer reliably.',
  },
  {
    q: 'Will transfers continue if I close the tab?',
    a: 'No. Browsers pause JavaScript, WebSockets, and WebRTC data channels when a tab is closed or suspended on mobile. Keep both devices open until SHA-256 verification completes.',
  },
  {
    q: 'What is stored in local history?',
    a: 'Only metadata (name, direction, byte size, method, status, timestamp) lives in your browser IndexedDB. File contents and shared text are never persisted.',
  },
];

export const HelpPage: React.FC = () => {
  return (
    <div className="space-y-12 max-w-4xl">
      <div className="border-b border-[#111110] dark:border-[#F2F1EC] pb-5">
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111110] dark:text-[#F2F1EC]">
          Help &amp; specification
        </h1>
        <p className="mt-1.5 font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">
          PAIRING · WEBRTC · ENCRYPTED RELAY · PRIVACY
        </p>
      </div>

      {/* Numbered Workflow Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-8">
        {[
          { num: '01', title: 'Pair', body: 'Scan the session QR code or type the 6-character code and approve the request on the host.' },
          { num: '02', title: 'Transmit', body: 'Drop files, paste screenshots (Ctrl/Cmd+V), or send plain text and validated URLs.' },
          { num: '03', title: 'Verify', body: 'Recipients approve every incoming file. Completion displays only after the SHA-256 digest matches.' },
        ].map((step) => (
          <div key={step.num} className="border-t border-[#111110] dark:border-[#F2F1EC] pt-4 space-y-2">
            <span className="font-mono text-xs text-[#FF4F17]">{step.num}</span>
            <h2 className="font-display text-xl font-bold text-[#111110] dark:text-[#F2F1EC]">{step.title}</h2>
            <p className="text-sm text-[#5A5852] dark:text-[#9A988F] leading-relaxed">{step.body}</p>
          </div>
        ))}
      </section>

      {/* Compatibility Matrix */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-bold text-[#111110] dark:text-[#F2F1EC]">Browser compatibility</h2>
        <div className="overflow-x-auto border-t border-[#111110] dark:border-[#F2F1EC]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#D6D3CB] dark:border-[#2D2C27] font-mono text-[11px] uppercase text-[#5A5852] dark:text-[#9A988F]">
                <th className="py-3 pr-4 font-medium">Browser</th>
                <th className="py-3 pr-4 font-medium">WebRTC P2P</th>
                <th className="py-3 pr-4 font-medium">Encrypted Relay</th>
                <th className="py-3 font-medium">PWA Install</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D6D3CB] dark:divide-[#2D2C27] text-[#111110] dark:text-[#F2F1EC]">
              <tr>
                <td className="py-3.5 pr-4 font-medium">Chrome / Edge</td>
                <td className="py-3.5 pr-4 font-mono text-xs">Supported</td>
                <td className="py-3.5 pr-4 font-mono text-xs">Supported</td>
                <td className="py-3.5 font-mono text-xs">Install prompt</td>
              </tr>
              <tr>
                <td className="py-3.5 pr-4 font-medium">Safari (iOS / macOS)</td>
                <td className="py-3.5 pr-4 font-mono text-xs">Supported</td>
                <td className="py-3.5 pr-4 font-mono text-xs">Supported</td>
                <td className="py-3.5 font-mono text-xs">Share → Add to Home Screen</td>
              </tr>
              <tr>
                <td className="py-3.5 pr-4 font-medium">Firefox</td>
                <td className="py-3.5 pr-4 font-mono text-xs">Supported</td>
                <td className="py-3.5 pr-4 font-mono text-xs">Supported</td>
                <td className="py-3.5 font-mono text-xs">Android menu / Desktop web</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* FAQ Accordion */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-bold text-[#111110] dark:text-[#F2F1EC]">Frequently asked questions</h2>
        <div className="border-t border-[#111110] dark:border-[#F2F1EC] divide-y divide-[#D6D3CB] dark:divide-[#2D2C27]">
          {FAQS.map((item) => (
            <details key={item.q} className="group py-5">
              <summary className="cursor-pointer list-none font-medium text-base text-[#111110] dark:text-[#F2F1EC] flex items-center justify-between gap-4">
                <span>{item.q}</span>
                <span className="font-mono text-lg text-[#FF4F17] group-open:rotate-45 transition-transform leading-none" aria-hidden="true">+</span>
              </summary>
              <p className="mt-3 text-sm text-[#5A5852] dark:text-[#9A988F] leading-relaxed max-w-2xl">{item.a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
};
