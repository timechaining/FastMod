import { useCallback, useMemo } from "react";
import { useAppStore } from "../stores/appStore";

export type ResolvedLang = "zh" | "en";

export function resolveLang(setting?: string): ResolvedLang {
  if (setting === "en") return "en";
  if (setting === "zh-CN" || setting === "zh") return "zh";
  const nav = typeof navigator !== "undefined" ? navigator.language || "" : "zh";
  return nav.toLowerCase().startsWith("zh") ? "zh" : "en";
}

export function isEnglishSetting(setting?: string): boolean {
  return resolveLang(setting) === "en";
}

export function redactLogText(text: string): string {
  return text.replace(/([A-Za-z]:[\\/])users([\\/])[^\\/\s)"']+/gi, "$1Users$2<USER>");
}

const GROUP_EN: Record<string, string> = {
  角色: "Characters",
  功能与界面: "UI & Gameplay",
  邦布: "Bangboo",
  "自定义 / 其他": "Custom / Other",
  未分类: "Uncategorized",
};

const GAME_NAME_EN: Record<string, string> = {
  绝区零: "Zenless Zone Zero",
  白银之城: "Silver Palace",
};

const SUBTITLE_EN: Record<string, string> = {
  "XXMI / ZZMI 隔离模式": "XXMI / ZZMI Isolated",
  "XXMI 隔离模式": "XXMI Isolated",
  "UE ~mods 隔离模式": "UE ~mods Isolated",
};

export function useI18n() {
  const language = useAppStore((s) => s.settings.language);
  const lang = useMemo(() => resolveLang(language), [language]);
  const isEn = lang === "en";

  const tx = useCallback(
    (zh: string, en: string) => (isEn ? en : zh),
    [isEn]
  );

  const formatGroupName = useCallback(
    (name: string) => {
      if (!isEn) return name;
      return GROUP_EN[name] ?? name;
    },
    [isEn]
  );

  const formatGameName = useCallback(
    (game: { slug?: string; name: string }) => {
      if (!isEn) return game.name;
      return GAME_NAME_EN[game.name] ?? game.name;
    },
    [isEn]
  );

  const formatGameSubtitle = useCallback(
    (subtitle: string) => {
      if (!isEn) return subtitle;
      return SUBTITLE_EN[subtitle] ?? subtitle;
    },
    [isEn]
  );

  return { lang, isEn, tx, formatGroupName, formatGameName, formatGameSubtitle };
}
