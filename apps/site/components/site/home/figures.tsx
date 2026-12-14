/*
 * Wireframe figures drawn for the home page: thin strokes, one cyan accent each.
 * Decorative (aria-hidden): the text next to each figure says the same thing.
 */
const line = "rgb(255 255 255 / 0.16)";
const soft = "rgb(255 255 255 / 0.07)";
const text = "rgb(255 255 255 / 0.55)";
const cyan = "#5ce1e6";

/* FIG_02: a question, then the AI answer with two cited sources. */
export function FigAnswer() {
  return (
    <svg viewBox="0 0 320 180" className="h-auto w-full" aria-hidden="true">
      <rect x="150" y="14" width="156" height="28" rx="12" fill={soft} stroke={line} />
      <rect x="162" y="24" width="110" height="3" rx="1.5" fill={text} />
      <rect x="162" y="31" width="70" height="3" rx="1.5" fill="rgb(255 255 255 / 0.3)" />
      <circle cx="24" cy="66" r="9" fill="none" stroke={cyan} />
      <rect x="21.5" y="61.5" width="5" height="9" rx="1" fill={cyan} />
      <rect x="40" y="54" width="206" height="68" rx="12" fill="rgb(92 225 230 / 0.05)" stroke="rgb(92 225 230 / 0.35)" />
      <rect x="52" y="66" width="164" height="3" rx="1.5" fill={text} />
      <rect x="52" y="74" width="178" height="3" rx="1.5" fill={text} />
      <rect x="52" y="82" width="122" height="3" rx="1.5" fill={text} />
      <rect x="52" y="96" width="82" height="16" rx="8" fill="none" stroke={line} />
      <rect x="60" y="102.5" width="54" height="3" rx="1.5" fill="rgb(255 255 255 / 0.4)" />
      <rect x="140" y="96" width="94" height="16" rx="8" fill="none" stroke={line} />
      <rect x="148" y="102.5" width="66" height="3" rx="1.5" fill="rgb(255 255 255 / 0.4)" />
      <text x="40" y="146" fill="rgb(255 255 255 / 0.45)" fontFamily="var(--font-mono)" fontSize="9" letterSpacing="0.5">
        2 SOURCES · CONFIDENCE 0.88
      </text>
    </svg>
  );
}

/* FIG_03: the AI hands over, a teammate picks the thread up. */
export function FigHandoff() {
  return (
    <svg viewBox="0 0 320 180" className="h-auto w-full" aria-hidden="true">
      <rect x="14" y="14" width="292" height="40" rx="10" fill={soft} stroke={line} />
      <circle cx="34" cy="34" r="8" fill="none" stroke={line} />
      <rect x="50" y="27" width="120" height="3" rx="1.5" fill={text} />
      <rect x="50" y="36" width="80" height="3" rx="1.5" fill="rgb(255 255 255 / 0.3)" />
      <rect x="236" y="26" width="58" height="16" rx="8" fill="none" stroke="rgb(251 191 36 / 0.6)" />
      <text x="245" y="37" fill="rgb(251 191 36 / 0.9)" fontFamily="var(--font-mono)" fontSize="8">
        HANDOFF
      </text>
      <path d="M34 54 V 84 H 60" fill="none" stroke={line} strokeDasharray="3 3" />
      <rect x="60" y="66" width="246" height="40" rx="10" fill="rgb(92 225 230 / 0.05)" stroke="rgb(92 225 230 / 0.35)" />
      <circle cx="80" cy="86" r="8" fill={cyan} />
      <text x="76.5" y="89" fill="#050506" fontFamily="var(--font-sans)" fontSize="8" fontWeight="600">
        A
      </text>
      <rect x="96" y="79" width="150" height="3" rx="1.5" fill={text} />
      <rect x="96" y="88" width="104" height="3" rx="1.5" fill="rgb(255 255 255 / 0.3)" />
      <rect x="60" y="118" width="246" height="26" rx="8" fill="rgb(251 191 36 / 0.05)" stroke="rgb(251 191 36 / 0.3)" strokeDasharray="3 3" />
      <rect x="72" y="129.5" width="120" height="3" rx="1.5" fill="rgb(251 191 36 / 0.55)" />
      <text x="60" y="164" fill="rgb(255 255 255 / 0.45)" fontFamily="var(--font-mono)" fontSize="9" letterSpacing="0.5">
        WEB · iOS · ANDROID · EMAIL
      </text>
    </svg>
  );
}

/* Outbound: an email series, trigger to goal, a dot travelling along the line. */
export function SeriesDiagram() {
  const nodes = [
    { x: 0, label: "Trigger", value: "user.signed_up" },
    { x: 1, label: "Wait", value: "2 days" },
    { x: 2, label: "Email", value: "Onboarding check-in" },
    { x: 3, label: "Goal", value: "activated" },
  ];
  return (
    <div className="relative">
      <span aria-hidden="true" className="absolute top-[22px] right-[12.5%] left-[12.5%] h-px bg-white/[0.16]" />
      <span aria-hidden="true" className="home-series-dot" />
      <ol className="relative grid grid-cols-4 gap-2">
        {nodes.map((n) => (
          <li key={n.label} className="flex flex-col items-center gap-2 text-center">
            <span
              className={`flex h-[46px] w-[46px] items-center justify-center rounded-xl bg-[#0d0e10] font-mono text-[10px] ${
                n.label === "Goal" ? "text-a-accent shadow-[inset_0_0_0_1px_rgb(92_225_230/0.45)]" : "text-a-muted shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12)]"
              }`}
              aria-hidden="true"
            >
              {String(n.x + 1).padStart(2, "0")}
            </span>
            <span className="text-[12px] leading-tight text-a-text">{n.label}</span>
            <code className="font-mono text-[10.5px] leading-tight break-words text-a-muted">{n.value}</code>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* Open source: where the code and the data go. */
export function ArchitectureDiagram() {
  const box = "rgb(255 255 255 / 0.03)";
  return (
    <svg viewBox="0 0 760 250" className="h-auto w-full min-w-[640px]" role="img" aria-labelledby="arch-title arch-desc">
      <title id="arch-title">How answel is deployed</title>
      <desc id="arch-desc">
        Your app and site talk to answel, either the managed cloud or your own self-hosted copy under AGPL-3.0. The
        deployed code is mirrored to a public GitHub repository, error reports are stored in the EU, and every
        workspace can be exported as JSON.
      </desc>
      <g fontFamily="var(--font-mono)" fontSize="11">
        <rect x="10" y="95" width="170" height="60" rx="12" fill={box} stroke={line} />
        <text x="95" y="121" textAnchor="middle" fill="#ededed" fontSize="12.5" fontFamily="var(--font-sans)">Your app & site</text>
        <text x="95" y="139" textAnchor="middle" fill={text}>widget · SDKs · API</text>

        <path d="M180 125 H 270" stroke={line} />
        <circle cx="270" cy="125" r="2.5" fill={cyan} />

        <rect x="270" y="40" width="220" height="170" rx="16" fill="rgb(92 225 230 / 0.04)" stroke="rgb(92 225 230 / 0.4)" />
        <text x="380" y="68" textAnchor="middle" fill="#ededed" fontSize="13" fontFamily="var(--font-sans)">answel</text>
        <rect x="292" y="86" width="176" height="44" rx="10" fill={box} stroke={line} />
        <text x="380" y="105" textAnchor="middle" fill="#ededed">Managed cloud</text>
        <text x="380" y="120" textAnchor="middle" fill={text}>Convex · AWS · Cloudflare</text>
        <text x="380" y="146" textAnchor="middle" fill={text} fontSize="10">or</text>
        <rect x="292" y="156" width="176" height="40" rx="10" fill={box} stroke={line} strokeDasharray="4 3" />
        <text x="380" y="173" textAnchor="middle" fill="#ededed">Self-hosted</text>
        <text x="380" y="187" textAnchor="middle" fill={text}>AGPL-3.0, your servers</text>

        <path d="M490 75 H 540 V 55 H 570" fill="none" stroke={line} />
        <path d="M490 125 H 570" fill="none" stroke={line} />
        <path d="M490 175 H 540 V 195 H 570" fill="none" stroke={line} />

        <rect x="570" y="30" width="180" height="50" rx="12" fill={box} stroke={line} />
        <text x="660" y="51" textAnchor="middle" fill="#ededed">Source mirror</text>
        <text x="660" y="67" textAnchor="middle" fill={text}>GitHub · every deploy</text>
        <rect x="570" y="100" width="180" height="50" rx="12" fill={box} stroke={line} />
        <text x="660" y="121" textAnchor="middle" fill="#ededed">Error logs</text>
        <text x="660" y="137" textAnchor="middle" fill={text}>filtered · stored in EU</text>
        <rect x="570" y="170" width="180" height="50" rx="12" fill={box} stroke={line} />
        <text x="660" y="191" textAnchor="middle" fill="#ededed">Your data</text>
        <text x="660" y="207" textAnchor="middle" fill={text}>JSON export · deletion</text>
      </g>
    </svg>
  );
}
