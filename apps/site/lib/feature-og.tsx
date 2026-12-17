import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 } as const;
export const OG_CONTENT_TYPE = "image/png";

const fontDir = path.join(process.cwd(), "node_modules/geist/dist/fonts");

let fontPromise:
  | Promise<{ sansRegular: ArrayBuffer; sansMedium: ArrayBuffer; monoMedium: ArrayBuffer }>
  | undefined;

function loadFonts() {
  if (!fontPromise) {
    fontPromise = Promise.all([
      readFile(path.join(fontDir, "geist-sans/Geist-Regular.ttf")),
      readFile(path.join(fontDir, "geist-sans/Geist-Medium.ttf")),
      readFile(path.join(fontDir, "geist-mono/GeistMono-Medium.ttf")),
    ]).then(([sansRegular, sansMedium, monoMedium]) => ({
      sansRegular: sansRegular.buffer.slice(
        sansRegular.byteOffset,
        sansRegular.byteOffset + sansRegular.byteLength
      ),
      sansMedium: sansMedium.buffer.slice(
        sansMedium.byteOffset,
        sansMedium.byteOffset + sansMedium.byteLength
      ),
      monoMedium: monoMedium.buffer.slice(
        monoMedium.byteOffset,
        monoMedium.byteOffset + monoMedium.byteLength
      ),
    }));
  }
  return fontPromise;
}

export async function renderFeatureOgImage({
  eyebrow,
  title,
  subtitle,
  footerLeft,
  footerRight,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  footerLeft: string;
  footerRight: string;
}) {
  const { sansRegular, sansMedium, monoMedium } = await loadFonts();

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          backgroundColor: "#0a0a0a",
          backgroundImage:
            "radial-gradient(circle at 50% -10%, rgba(92, 225, 230, 0.16), transparent 58%)",
          color: "#ededed",
          fontFamily: "Geist",
        }}
      >
        {/* Top bar: official answel logo + eyebrow pill */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <svg width="166" height="35" viewBox="0 0 4129 871">
            <g transform="translate(-100.58 5.92) scale(40.2333)">
              <path
                fill="#5ce1e6"
                d="M5.5 2.5h13a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H10l-5 4v-4h0.5a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3z"
              />
              <path fill="#0a0a0a" d="M10.75 6.5h2.5v7h-2.5z" />
            </g>
            <g transform="translate(977 0)">
              <path
                transform="translate(-39 -295)"
                fill="#ededed"
                d="M225 1017Q141 1017 90 978.5Q39 940 39 871Q39 802 82 763Q125 724 213 707L390 672Q390 615 364 586.5Q338 558 287 558Q241 558 214.5 579.5Q188 601 178 641L48 635Q64 550 126 504.5Q188 459 287 459Q401 459 459.5 516.5Q518 574 518 681L518 875Q518 896 525.5 904Q533 912 548 912L565 912L565 1005Q559 1007 545.5 1008Q532 1009 518 1009Q485 1009 459 998.5Q433 988 419 961.5Q405 935 405 889L416 897Q408 932 381.5 959.5Q355 987 315 1002Q275 1017 225 1017ZM251 924Q294 924 325 907Q356 890 373 860Q390 830 390 789L390 759L252 787Q209 796 190.5 813.5Q172 831 172 859Q172 890 192.5 907Q213 924 251 924ZM600 1005L600 471L716 471L721 621L706 615Q714 559 739 525Q764 491 800 475Q836 459 879 459Q938 459 978.5 485Q1019 511 1040 556.5Q1061 602 1061 662L1061 1005L933 1005L933 703Q933 658 924 627Q915 596 894.5 579.5Q874 563 840 563Q789 563 758.5 599Q728 635 728 703L728 1005L600 1005ZM1368 1017Q1287 1017 1233.5 994Q1180 971 1152 930Q1124 889 1120 837L1251 831Q1258 873 1285 896Q1312 919 1369 919Q1414 919 1437.5 904.5Q1461 890 1461 859Q1461 841 1452.5 829Q1444 817 1419.5 808Q1395 799 1348 790Q1267 776 1221 755.5Q1175 735 1156.5 704Q1138 673 1138 627Q1138 552 1195.5 505.5Q1253 459 1364 459Q1441 459 1490.5 483.5Q1540 508 1565.5 548.5Q1591 589 1595 639L1465 645Q1464 620 1453 600Q1442 580 1420 568.5Q1398 557 1362 557Q1317 557 1293.5 575Q1270 593 1270 623Q1270 644 1279.5 658Q1289 672 1312 680.5Q1335 689 1375 696Q1457 708 1505 729Q1553 750 1573.5 781.5Q1594 813 1594 857Q1594 934 1532.5 975.5Q1471 1017 1368 1017ZM1766 1005L1605 471L1736 471L1840 860L1947 471L2059 471L2167 860L2271 471L2402 471L2241 1005L2109 1005L2003 647L1898 1005L1766 1005ZM2674 1017Q2594 1017 2535 982.5Q2476 948 2444 885Q2412 822 2412 738Q2412 654 2444 591.5Q2476 529 2534.5 494Q2593 459 2671 459Q2747 459 2804.5 493Q2862 527 2893 591Q2924 655 2924 745L2924 774L2545 774Q2549 844 2583.5 879.5Q2618 915 2675 915Q2718 915 2746.5 895.5Q2775 876 2786 841L2917 849Q2895 927 2830.5 972Q2766 1017 2674 1017ZM2545 688L2792 688Q2788 623 2755 591.5Q2722 560 2671 560Q2620 560 2586.5 593Q2553 626 2545 688ZM3112 1005Q3054 1005 3019 975Q2984 945 2984 879L2984 295L3112 295L3112 866Q3112 886 3122.5 896Q3133 906 3152 906L3191 906L3191 1005L3112 1005Z"
              />
            </g>
          </svg>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              borderRadius: "999px",
              border: "1px solid rgba(92, 225, 230, 0.35)",
              backgroundColor: "rgba(92, 225, 230, 0.08)",
              padding: "8px 18px",
              fontFamily: "Geist Mono",
              fontSize: "16px",
              letterSpacing: "0.08em",
              color: "#5ce1e6",
            }}
          >
            {eyebrow}
          </div>
        </div>

        {/* Center copy */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "22px",
            maxWidth: "980px",
          }}
        >
          <div
            style={{
              fontSize: "66px",
              fontWeight: 500,
              lineHeight: 1.04,
              letterSpacing: "-0.04em",
              color: "#ffffff",
            }}
          >
            {title}
          </div>
          <div
            style={{
              fontSize: "28px",
              fontWeight: 400,
              lineHeight: 1.4,
              color: "#a1a1a1",
            }}
          >
            {subtitle}
          </div>
        </div>

        {/* Bottom hairline & metadata */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid #262626",
            paddingTop: "24px",
            fontFamily: "Geist Mono",
            fontSize: "18px",
            color: "#a1a1a1",
          }}
        >
          <span>{footerLeft}</span>
          <span style={{ color: "#5ce1e6" }}>{footerRight}</span>
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: [
        { name: "Geist", data: sansRegular, weight: 400, style: "normal" },
        { name: "Geist", data: sansMedium, weight: 500, style: "normal" },
        { name: "Geist Mono", data: monoMedium, weight: 500, style: "normal" },
      ],
    }
  );
}
