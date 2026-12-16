import { Play } from "lucide-react";
import { useI18n } from "../lib/i18n";

interface LaunchButtonProps {
  buttonStyle: string;
  accentColor: string;
  size?: "hero" | "mini";
  isRunning?: boolean;
  onClick: () => void;
}

export function LaunchButton({
  buttonStyle,
  accentColor,
  size = "hero",
  isRunning = false,
  onClick,
}: LaunchButtonProps) {
  const { tx } = useI18n();
  const isHero = size === "hero";
  const isGold = buttonStyle === "silver_gold";
  const isPrism = buttonStyle === "zzz_prism";

  const sizeClass = isHero
    ? "h-14 pl-3.5 pr-8 gap-3.5 text-base"
    : "h-8 pl-1.5 pr-3.5 gap-1.5 text-xs";

  const badgeSize = isHero ? "w-8 h-8" : "w-5 h-5";
  const playIconSize = isHero ? "w-3.5 h-3.5" : "w-2.5 h-2.5";

  if (isRunning) {
    return (
      <button
        type="button"
        disabled
        title={tx("检测到游戏主程序正在运行", "Game process is running")}
        className={`relative overflow-hidden rounded-full font-semibold flex items-center cursor-default bg-emerald-500/20 backdrop-blur-xl border border-emerald-400/45 text-emerald-100 ${
          isHero ? "h-14 px-7 gap-3 text-base" : "h-8 px-3.5 gap-2 text-xs"
        }`}
        style={{ boxShadow: "0 6px 18px rgba(0, 0, 0, 0.35)" }}
      >
        <span className="relative flex h-2.5 w-2.5 shrink-0">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400" />
        </span>
        <span className="tracking-[0.04em]">{tx("游戏运行中", "Running")}</span>
      </button>
    );
  }

  if (isGold) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`relative overflow-hidden rounded-full font-semibold flex items-center cursor-pointer transition-[filter] duration-200 hover:brightness-110 active:brightness-95 ${sizeClass}`}
        style={{
          backgroundImage: "url('/assets/textures/silver-gold-btn.png')",
          backgroundSize: "cover",
          backgroundPosition: "center",
          boxShadow: "0 6px 18px rgba(0, 0, 0, 0.35)",
          color: "#1A1C20",
        }}
      >
        <span
          className={`relative z-10 rounded-full bg-[#1D1E22] flex items-center justify-center shrink-0 ${badgeSize}`}
        >
          <Play className={`${playIconSize} text-[#FAF5E4] fill-[#FAF5E4] translate-x-[0.5px]`} />
        </span>
        <span className="relative z-10 tracking-[0.06em]">{tx("开始游戏", "Launch")}</span>
      </button>
    );
  }

  if (isPrism) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`relative overflow-hidden rounded-full font-bold flex items-center cursor-pointer transition-[filter] duration-200 hover:brightness-110 active:brightness-95 ${sizeClass}`}
        style={{
          backgroundImage: "url('/assets/textures/zzz-prism-btn.png')",
          backgroundSize: "cover",
          backgroundPosition: "center",
          boxShadow: "0 6px 18px rgba(0, 0, 0, 0.35)",
          color: "#0D1526",
        }}
      >
        <span
          className={`relative z-10 rounded-full bg-[#101828] flex items-center justify-center shrink-0 ${badgeSize}`}
        >
          <Play className={`${playIconSize} text-[#DDF6FF] fill-[#DDF6FF] translate-x-[0.5px]`} />
        </span>
        <span className="relative z-10 tracking-[0.06em]">{tx("开始游戏", "Launch")}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative overflow-hidden rounded-full font-bold text-black flex items-center cursor-pointer transition-[filter] duration-200 hover:brightness-110 active:brightness-95 ${sizeClass}`}
      style={{
        backgroundColor: accentColor,
        boxShadow: "0 6px 18px rgba(0, 0, 0, 0.35)",
      }}
    >
      <span
        className={`rounded-full bg-black/90 flex items-center justify-center shrink-0 ${badgeSize}`}
      >
        <Play
          className={`${playIconSize} translate-x-[0.5px]`}
          style={{ color: accentColor, fill: accentColor }}
        />
      </span>
      <span>{tx("开始游戏", "Launch")}</span>
    </button>
  );
}
