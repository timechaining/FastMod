import {
  AlertCircle,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Heart,
  History,
  Languages,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../lib/i18n";
import { translateLocallyToZh } from "../lib/localTranslator";
import { api, openExternalUrl } from "../lib/tauri";
import { useAppStore } from "../stores/appStore";
import type {
  Category,
  GbModDetail,
  GbModSummary,
  GbSavedMod,
  GbSection,
  NsfwFilter,
  TranslationResult,
} from "../types";

type StoreViewMode = "browse" | "favorites" | "history";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatUnixDate(ts: number): string {
  if (!ts || ts <= 0) return "";
  const d = new Date(ts * 1000);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function formatUnixDateTime(ts: number): string {
  if (!ts || ts <= 0) return "";
  const d = new Date(ts * 1000);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function formatIsoShort(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  if (d.getFullYear() === now.getFullYear()) {
    return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function formatSize(bytes: number, unknownText: string): string {
  if (!bytes) return unknownText;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${(bytes / 1024).toFixed(0)} KB`;
}

function parseGbUrlInput(raw: string): { id: number; section: GbSection } | null {
  const trimmed = raw.trim();
  const modMatch = trimmed.match(/gamebanana\.com\/mods\/(\d+)/i);
  if (modMatch) return { id: Number(modMatch[1]), section: "Mod" };
  const toolMatch = trimmed.match(/gamebanana\.com\/tools\/(\d+)/i);
  if (toolMatch) return { id: Number(toolMatch[1]), section: "Tool" };
  const soundMatch = trimmed.match(/gamebanana\.com\/sounds\/(\d+)/i);
  if (soundMatch) return { id: Number(soundMatch[1]), section: "Sound" };
  return null;
}

function buildPageNumbers(current: number, total: number): Array<number | "..."> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | "..."> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push("...");
  for (let p = start; p <= end; p++) {
    pages.push(p);
  }
  if (end < total - 1) pages.push("...");
  pages.push(total);
  return pages;
}

function isMostlyChineseClient(text: string): boolean {
  const nonWs = text.replace(/\s+/g, "");
  if (!nonWs) return false;
  const cjk = (nonWs.match(/[\u4e00-\u9fff]/g) ?? []).length;
  return cjk >= 2 && cjk / nonWs.length >= 0.3;
}

function savedModKey(section: string, gbModId: number): string {
  return `${section}:${gbModId}`;
}

export function GameBananaStoreView() {
  const { isEn, tx, formatGroupName, formatGameName } = useI18n();
  const games = useAppStore((s) => s.games);
  const selectedGameId = useAppStore((s) => s.selectedGameId);
  const discoverGameId = useAppStore((s) => s.discoverGameId);
  const setDiscoverGameId = useAppStore((s) => s.setDiscoverGameId);
  const settings = useAppStore((s) => s.settings);
  const saveSettings = useAppStore((s) => s.saveSettings);
  const installGbMod = useAppStore((s) => s.installGbMod);
  const pushToast = useAppStore((s) => s.pushToast);

  const activeGameId = discoverGameId ?? selectedGameId ?? games[0]?.id ?? null;
  const activeGame = games.find((g) => g.id === activeGameId) ?? null;

  const [viewMode, setViewMode] = useState<StoreViewMode>("browse");
  const [section, setSection] = useState<GbSection>("Mod");
  const [nsfwFilter, setNsfwFilter] = useState<NsfwFilter>("all");
  const [blurNsfw, setBlurNsfw] = useState(true);

  const [storeCats, setStoreCats] = useState<Category[]>([]);
  const [syncingCats, setSyncingCats] = useState(false);
  const [selectedGbCatId, setSelectedGbCatId] = useState<number | null>(null);
  const [catSearch, setCatSearch] = useState("");
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({
    "邦布": true,
  });

  const [searchInput, setSearchInput] = useState("");
  const [activeSearch, setActiveSearch] = useState("");
  const [sort, setSort] = useState("Generic_Newest");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [jumpPageInput, setJumpPageInput] = useState("");
  const feedScrollRef = useRef<HTMLDivElement | null>(null);

  const [loadingList, setLoadingList] = useState(false);
  const [records, setRecords] = useState<GbModSummary[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [isComplete, setIsComplete] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [favorites, setFavorites] = useState<GbSavedMod[]>([]);
  const [history, setHistory] = useState<GbSavedMod[]>([]);

  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<GbModDetail | null>(null);
  const [detailSection, setDetailSection] = useState<GbSection>("Mod");
  const [activeGalleryIdx, setActiveGalleryIdx] = useState(0);

  // Auto-translation state inside Detail Modal (defaults ON only for Chinese UI)
  const [autoTranslate, setAutoTranslate] = useState(!isEn);
  const [showTranslated, setShowTranslated] = useState(!isEn);

  useEffect(() => {
    setAutoTranslate(!isEn);
    setShowTranslated(!isEn);
  }, [isEn]);
  const [translating, setTranslating] = useState(false);
  const [localProgressText, setLocalProgressText] = useState<string | null>(null);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [translateProvider, setTranslateProvider] = useState<string | null>(null);
  const [translatedTitle, setTranslatedTitle] = useState<string | null>(null);
  const [translatedDesc, setTranslatedDesc] = useState<string | null>(null);
  const [translatedFileDescs, setTranslatedFileDescs] = useState<Record<number, string>>({});
  const translateReqIdRef = useRef(0);

  const favoriteKeySet = useMemo(() => {
    const s = new Set<string>();
    for (const f of favorites) {
      s.add(savedModKey(f.section || "Mod", f.gb_mod_id));
    }
    return s;
  }, [favorites]);

  const refreshSavedLists = useCallback(async (gameId: string) => {
    const [favs, hist] = await Promise.all([
      api.gbListFavorites(gameId).catch(() => []),
      api.gbListHistory(gameId).catch(() => []),
    ]);
    setFavorites(favs);
    setHistory(hist);
  }, []);

  useEffect(() => {
    if (!activeGameId) return;
    setSelectedGbCatId(null);
    setViewMode("browse");
    setPage(1);
    setTotalPages(1);
    setJumpPageInput("");
    setActiveSearch("");
    setSearchInput("");
    api
      .listCategories(activeGameId)
      .then((cats) => setStoreCats(cats))
      .catch(() => setStoreCats([]));
    refreshSavedLists(activeGameId);
  }, [activeGameId, refreshSavedLists]);

  const fetchMods = useCallback(async () => {
    if (!activeGameId || viewMode !== "browse") return;
    setLoadingList(true);
    setListError(null);
    try {
      const res = await api.gbBrowseMods(
        activeGameId,
        section === "Mod" && !activeSearch ? selectedGbCatId : null,
        activeSearch || null,
        sort,
        page,
        section
      );
      setRecords(res.records);
      setTotalCount(res.total_count);
      setIsComplete(res.is_complete);
      setTotalPages(Math.max(1, res.total_pages || 1));
    } catch (e) {
      setListError(typeof e === "string" ? e : String(e));
      setRecords([]);
    } finally {
      setLoadingList(false);
    }
  }, [activeGameId, viewMode, section, selectedGbCatId, activeSearch, sort, page]);

  useEffect(() => {
    fetchMods();
  }, [fetchMods]);

  const goToPage = useCallback(
    (target: number) => {
      const clamped = Math.max(1, Math.min(totalPages, Math.floor(target)));
      setPage(clamped);
      feedScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    },
    [totalPages]
  );

  const handleJumpPageSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(jumpPageInput.trim(), 10);
    if (!Number.isFinite(parsed) || parsed < 1) return;
    goToPage(parsed);
    setJumpPageInput("");
  };

  const handleSyncCats = async () => {
    if (!activeGameId) return;
    setSyncingCats(true);
    try {
      const synced = await api.syncGamebananaCategories(activeGameId);
      setStoreCats(synced);
      pushToast(
        "success",
        tx(`已同步 ${synced.length} 个角色分类与头像`, `Synced ${synced.length} categories & icons`)
      );
    } catch (e) {
      pushToast("error", String(e));
    } finally {
      setSyncingCats(false);
    }
  };

  const translateSingleText = useCallback(
    async (raw: string, engine: string, mirror: string): Promise<TranslationResult> => {
      const trimmed = raw.trim();
      if (!trimmed || isMostlyChineseClient(trimmed)) {
        return { text: raw, provider: "original", from_cache: false };
      }

      if (engine === "local_model") {
        const cached = await api.getTranslationCache(raw).catch(() => null);
        if (cached) return cached;

        const translated = await translateLocallyToZh(raw, mirror, (p) => {
          if (p.status === "progress" && typeof p.progress === "number") {
            setLocalProgressText(tx(`离线模型加载 ${Math.round(p.progress)}%`, `Loading model ${Math.round(p.progress)}%`));
          } else if (p.status === "ready") {
            setLocalProgressText(tx("离线模型推理中...", "Translating locally..."));
          }
        });
        api.saveTranslationCache(raw, translated, "本地离线模型").catch(() => {});
        return { text: translated, provider: tx("本地离线模型", "Offline Model"), from_cache: false };
      }

      return api.translateTextToZh(raw);
    },
    []
  );

  const runTranslation = useCallback(
    async (d: GbModDetail, overrideEngine?: string) => {
      const reqId = ++translateReqIdRef.current;
      const engine = overrideEngine ?? settings.translation_engine ?? "auto";
      const mirror = settings.local_model_mirror || "https://hf-mirror.com";

      setTranslating(true);
      setTranslateError(null);
      setLocalProgressText(engine === "local_model" ? tx("正在启动离线模型...", "Starting offline model...") : null);

      try {
        const titleRes = await translateSingleText(d.name, engine, mirror);
        if (translateReqIdRef.current !== reqId) return;

        const descRes = d.description_text
          ? await translateSingleText(d.description_text, engine, mirror)
          : { text: "", provider: "original", from_cache: false };
        if (translateReqIdRef.current !== reqId) return;

        const fileMap: Record<number, string> = {};
        for (const f of d.files) {
          if (f.description.trim()) {
            const fRes = await translateSingleText(f.description, engine, mirror);
            if (translateReqIdRef.current !== reqId) return;
            fileMap[f.id] = fRes.text;
          }
        }

        setTranslatedTitle(titleRes.text || null);
        setTranslatedDesc(descRes.text || null);
        setTranslatedFileDescs(fileMap);
        const usedProvider =
          [descRes, titleRes].find((r) => r.provider !== "original")?.provider ?? null;
        const cachedTag = [descRes, titleRes].some((r) => r.from_cache) ? tx(" · 缓存", " · Cached") : "";
        setTranslateProvider(usedProvider ? `${usedProvider}${cachedTag}` : null);
      } catch (err) {
        if (translateReqIdRef.current !== reqId) return;
        const msg = err instanceof Error ? err.message : String(err);
        setTranslateError(msg);
      } finally {
        if (translateReqIdRef.current === reqId) {
          setTranslating(false);
          setLocalProgressText(null);
        }
      }
    },
    [settings.translation_engine, settings.local_model_mirror, translateSingleText]
  );

  const handleSwitchToLocalOffline = async () => {
    await saveSettings({ ...settings, translation_engine: "local_model" });
    if (detail) {
      setAutoTranslate(true);
      setShowTranslated(true);
      runTranslation(detail, "local_model");
    }
  };

  const handleToggleFavorite = async (item: GbSavedMod, e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      const nowFav = await api.gbToggleFavorite(item);
      if (activeGameId) {
        api.gbListFavorites(activeGameId).then(setFavorites).catch(() => {});
      }
      pushToast(
        "success",
        nowFav
          ? tx(`已收藏「${item.name}」`, `Added "${item.name}" to favorites`)
          : tx(`已取消收藏「${item.name}」`, `Removed "${item.name}" from favorites`)
      );
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  const handleRemoveHistoryItem = async (item: GbSavedMod, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!activeGameId) return;
    try {
      await api.gbRemoveHistoryItem(activeGameId, item.gb_mod_id, item.section || "Mod");
      setHistory((prev) =>
        prev.filter((h) => !(h.gb_mod_id === item.gb_mod_id && h.section === item.section))
      );
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  const handleClearHistory = async () => {
    if (!activeGameId) return;
    try {
      await api.gbClearHistory(activeGameId);
      setHistory([]);
      pushToast("success", tx("已清空浏览历史", "Browsing history cleared"));
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  const openDetailModal = async (
    gbModId: number,
    targetSection: GbSection = section,
    hint?: Partial<GbModSummary | GbSavedMod>
  ) => {
    translateReqIdRef.current += 1;
    setDetailSection(targetSection);
    setDetailLoading(true);
    setDetail(null);
    setActiveGalleryIdx(0);
    setTranslatedTitle(null);
    setTranslatedDesc(null);
    setTranslatedFileDescs({});
    setTranslateError(null);
    setTranslateProvider(null);
    setLocalProgressText(null);
    setShowTranslated(!isEn);
    try {
      const d = await api.gbGetModDetail(gbModId, targetSection);
      setDetail(d);

      if (activeGameId) {
        const histPayload: GbSavedMod = {
          game_id: activeGameId,
          gb_mod_id: d.id,
          section: targetSection,
          name: d.name,
          author: d.author,
          likes: hint?.likes ?? 0,
          views: hint?.views ?? 0,
          date_added: d.date_added || hint?.date_added || 0,
          date_modified: d.date_modified || hint?.date_modified || 0,
          profile_url: d.profile_url,
          thumbnail_url: hint?.thumbnail_url ?? d.images[0] ?? null,
          cover_url: hint?.cover_url ?? d.images[0] ?? null,
          category_name: d.category_name ?? hint?.category_name ?? null,
          has_nsfw: d.has_nsfw,
          timestamp: "",
        };
        api
          .gbRecordHistory(histPayload)
          .then(() => api.gbListHistory(activeGameId))
          .then(setHistory)
          .catch(() => {});
      }

      if (autoTranslate) {
        runTranslation(d);
      }
    } catch (e) {
      pushToast("error", `${tx("读取详情失败", "Failed to load details")}: ${String(e)}`);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const direct = parseGbUrlInput(searchInput);
    if (direct) {
      openDetailModal(direct.id, direct.section);
      return;
    }
    if (viewMode === "browse") {
      setPage(1);
    }
    setActiveSearch(searchInput.trim());
  };

  const groupedGbCategories = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    const filtered = storeCats
      .filter((c) => c.gb_category_id !== null)
      .filter((c) => !q || c.name.toLowerCase().includes(q));

    const map = new Map<string, Category[]>();
    for (const c of filtered) {
      const key = c.group_name || "角色";
      const arr = map.get(key) ?? [];
      arr.push(c);
      map.set(key, arr);
    }

    const order = ["角色", "功能与界面", "邦布"];
    const out: Array<{ group: string; items: Category[] }> = [];
    for (const k of order) {
      const items = map.get(k);
      if (items && items.length > 0) {
        out.push({
          group: k,
          items: [...items].sort((a, b) => a.name.localeCompare(b.name, "en")),
        });
        map.delete(k);
      }
    }
    for (const [k, items] of map.entries()) {
      out.push({ group: k, items });
    }
    return out;
  }, [storeCats, catSearch]);

  const filteredRecords = useMemo(() => {
    if (nsfwFilter === "sfw") return records.filter((r) => !r.has_nsfw);
    if (nsfwFilter === "nsfw") return records.filter((r) => r.has_nsfw);
    return records;
  }, [records, nsfwFilter]);

  const filteredSavedRecords = useMemo(() => {
    const source = viewMode === "favorites" ? favorites : history;
    const q = searchInput.trim().toLowerCase();
    return source.filter((r) => {
      if (nsfwFilter === "sfw" && r.has_nsfw) return false;
      if (nsfwFilter === "nsfw" && !r.has_nsfw) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.author.toLowerCase().includes(q) ||
        (r.category_name ?? "").toLowerCase().includes(q)
      );
    });
  }, [viewMode, favorites, history, nsfwFilter, searchInput]);

  const pageNumbers = useMemo(() => buildPageNumbers(page, totalPages), [page, totalPages]);

  const latestFileDate = useMemo(() => {
    if (!detail || detail.files.length <= 1) return 0;
    const maxTs = detail.files.reduce((acc, f) => Math.max(acc, f.date_added || 0), 0);
    return maxTs;
  }, [detail]);

  if (!activeGame) {
    return (
      <div className="p-8 text-sm text-white/60">
        {tx("请先在「游戏库与模板」中添加至少一款游戏。", "Please add at least one game in Library first.")}
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* Top Toolbar */}
      <div className="px-6 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2.5 bg-black/20 shrink-0">
        {/* Game Switcher + Section Switcher */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5">
            {games.map((g) => (
              <button
                key={g.id}
                onClick={() => setDiscoverGameId(g.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-all border ${
                  g.id === activeGame.id
                    ? "text-black font-semibold border-transparent"
                    : "bg-white/[0.05] text-white/75 border-white/10 hover:bg-white/12"
                }`}
                style={g.id === activeGame.id ? { backgroundColor: g.accent_color } : undefined}
              >
                {formatGameName(g)}
              </button>
            ))}
          </div>

          <div className="h-4 w-px bg-white/12" />

          {/* Section Switcher: Mods / Tools / Sounds */}
          <div className="flex items-center rounded-full bg-white/[0.05] p-0.5 border border-white/10 text-xs">
            {(
              [
                ["Mod", "Mods"],
                ["Tool", tx("工具 Tools", "Tools")],
                ["Sound", tx("音效 Sounds", "Sounds")],
              ] as const
            ).map(([sec, label]) => (
              <button
                key={sec}
                onClick={() => {
                  setViewMode("browse");
                  setSection(sec);
                  setSelectedGbCatId(null);
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
                  viewMode === "browse" && section === sec
                    ? "bg-white/18 text-white font-semibold"
                    : "text-white/60 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Saved Lists: Favorites & Browsing History */}
          <div className="flex items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode((m) => (m === "favorites" ? "browse" : "favorites"))}
              className={`px-3 py-1.5 rounded-full border flex items-center gap-1.5 cursor-pointer transition-colors ${
                viewMode === "favorites"
                  ? "bg-amber-400/18 border-amber-300/45 text-amber-200 font-semibold"
                  : "bg-white/[0.05] border-white/10 text-white/70 hover:text-white hover:bg-white/10"
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${viewMode === "favorites" ? "fill-amber-300 text-amber-300" : ""}`} />
              <span>{tx("收藏", "Favorites")}</span>
              {favorites.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-white/12 text-[10px]">
                  {favorites.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setViewMode((m) => (m === "history" ? "browse" : "history"))}
              className={`px-3 py-1.5 rounded-full border flex items-center gap-1.5 cursor-pointer transition-colors ${
                viewMode === "history"
                  ? "bg-sky-400/18 border-sky-300/45 text-sky-200 font-semibold"
                  : "bg-white/[0.05] border-white/10 text-white/70 hover:text-white hover:bg-white/10"
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>{tx("历史", "History")}</span>
              {history.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-white/12 text-[10px]">
                  {history.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Search / Direct GB URL Paste */}
        <form onSubmit={handleSearchSubmit} className="flex-1 min-w-[240px] max-w-sm flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-white/40 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={tx("搜索或粘贴 gamebanana.com/mods/...", "Search or paste gamebanana.com/mods/...")}
              className="w-full pl-8 pr-7 py-1.5 rounded-full bg-white/[0.07] border border-white/10 text-xs focus:outline-none focus:border-white/30"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setActiveSearch("");
                  setPage(1);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/45 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="px-3 py-1.5 rounded-full bg-white/12 hover:bg-white/20 text-xs font-medium cursor-pointer"
          >
            {tx("搜索", "Search")}
          </button>
        </form>

        {/* Sort + Content Rating Filter + NSFW Blur */}
        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={sort}
            disabled={viewMode !== "browse" || Boolean(activeSearch)}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 rounded-full bg-[#161a26] border border-white/10 text-xs focus:outline-none disabled:opacity-45"
          >
            <option value="Generic_Newest">{tx("最新发布", "Newest")}</option>
            <option value="Generic_MostLiked">{tx("最多点赞", "Most Liked")}</option>
            <option value="Generic_MostDownloaded">{tx("最多下载", "Most Downloaded")}</option>
            <option value="Generic_LatestUpdated">{tx("最近更新", "Recently Updated")}</option>
            <option value="Generic_MostViewed">{tx("最多浏览", "Most Viewed")}</option>
          </select>

          <div className="flex items-center rounded-full bg-white/[0.05] p-0.5 border border-white/10 text-[11px]">
            {(
              [
                ["all", tx("全部", "All")],
                ["sfw", tx("仅 SFW", "SFW")],
                ["nsfw", tx("仅 NSFW", "NSFW")],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setNsfwFilter(k)}
                className={`px-2.5 py-1 rounded-full cursor-pointer transition-colors ${
                  nsfwFilter === k
                    ? "bg-white/16 text-white font-medium"
                    : "text-white/55 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setBlurNsfw((v) => !v)}
            title={tx("开启后模糊显示含敏感标签的预览图", "Blur NSFW thumbnails")}
            className={`px-2.5 py-1.5 rounded-full text-xs flex items-center gap-1.5 border cursor-pointer transition-colors ${
              blurNsfw
                ? "bg-amber-400/15 border-amber-400/35 text-amber-200"
                : "bg-white/[0.06] border-white/10 text-white/70"
            }`}
          >
            {blurNsfw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {tx("模糊", "Blur")}
          </button>
        </div>
      </div>

      {/* Main Split: Left Grouped GB Categories + Right Mod Feed */}
      <div className="flex-1 flex min-h-0">
        {viewMode === "browse" && section === "Mod" && (
          <aside className="w-56 shrink-0 border-r border-white/10 p-3 flex flex-col gap-2 bg-black/20 overflow-hidden">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold text-white/50">{tx("按角色 / 分类浏览", "Categories")}</span>
              <button
                onClick={handleSyncCats}
                disabled={syncingCats}
                title={tx("从 GameBanana 同步分类与角色头像", "Sync categories & character icons")}
                className="px-2 py-1 rounded-lg bg-white/[0.07] hover:bg-white/15 text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${syncingCats ? "animate-spin" : ""}`} />
                {tx("同步", "Sync")}
              </button>
            </div>

            {storeCats.length > 6 && (
              <input
                value={catSearch}
                onChange={(e) => setCatSearch(e.target.value)}
                placeholder={tx("筛选角色...", "Filter categories...")}
                className="px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] focus:outline-none"
              />
            )}

            <div className="flex-1 overflow-y-auto space-y-1 pr-0.5 min-h-0">
              <button
                onClick={() => {
                  setSelectedGbCatId(null);
                  setActiveSearch("");
                  setPage(1);
                }}
                className={`w-full px-2.5 py-2 rounded-xl text-xs text-left cursor-pointer transition-colors ${
                  selectedGbCatId === null && !activeSearch
                    ? "bg-white/15 text-white font-semibold"
                    : "text-white/70 hover:bg-white/[0.07]"
                }`}
              >
                {tx("全部分类 (热门 / 最新)", "All Categories")}
              </button>

              {groupedGbCategories.length === 0 ? (
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 text-[11px] text-white/55 space-y-2 mt-2">
                  <p>{tx(`尚未同步「${activeGame.name}」的香蕉网角色分类。`, `Categories not synced for ${activeGame.name} yet.`)}</p>
                  <button
                    onClick={handleSyncCats}
                    className="w-full py-1.5 rounded-lg text-black font-semibold cursor-pointer"
                    style={{ backgroundColor: activeGame.accent_color }}
                  >
                    {tx("立即拉取全角色列表", "Sync Now")}
                  </button>
                </div>
              ) : (
                groupedGbCategories.map(({ group, items }) => {
                  const isCollapsed = !catSearch.trim() && Boolean(collapsedGroups[group]);
                  return (
                    <div key={group} className="pt-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedGroups((s) => ({ ...s, [group]: !s[group] }))
                        }
                        className="w-full px-2 py-1 flex items-center justify-between text-[10px] font-semibold text-white/45 hover:text-white/80 cursor-pointer"
                      >
                        <span className="flex items-center gap-1">
                          {isCollapsed ? (
                            <ChevronRight className="w-3 h-3" />
                          ) : (
                            <ChevronDown className="w-3 h-3" />
                          )}
                          {formatGroupName(group)}
                        </span>
                        <span>{items.length}</span>
                      </button>

                      {!isCollapsed && (
                        <div className="space-y-0.5 mt-0.5">
                          {items.map((c) => {
                            const active = selectedGbCatId === c.gb_category_id && !activeSearch;
                            return (
                              <button
                                key={c.id}
                                onClick={() => {
                                  setSelectedGbCatId(c.gb_category_id);
                                  setActiveSearch("");
                                  setPage(1);
                                }}
                                className={`w-full px-2 py-1.5 rounded-xl text-xs flex items-center gap-2 text-left cursor-pointer transition-colors ${
                                  active
                                    ? "bg-white/15 text-white font-semibold"
                                    : "text-white/75 hover:bg-white/[0.07]"
                                }`}
                              >
                                {c.icon_url && (
                                  <img
                                    src={c.icon_url}
                                    alt=""
                                    loading="lazy"
                                    className="w-5 h-5 rounded-md object-cover bg-white/10 shrink-0"
                                  />
                                )}
                                <span className="truncate">{c.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        )}

        {/* Mod Cards Feed */}
        <div ref={feedScrollRef} className="flex-1 overflow-y-auto p-6 flex flex-col gap-5">
          {viewMode !== "browse" ? (
            <>
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5">
                  {viewMode === "favorites" ? (
                    <Star className="w-4 h-4 text-amber-300 fill-amber-300" />
                  ) : (
                    <History className="w-4 h-4 text-sky-300" />
                  )}
                  <h2 className="text-sm font-semibold text-white">
                    {viewMode === "favorites"
                      ? tx("我的收藏", "Favorites")
                      : tx("最近浏览历史", "Browsing History")}
                  </h2>
                  <span className="text-xs text-white/45">({filteredSavedRecords.length})</span>
                </div>

                <div className="flex items-center gap-2">
                  {viewMode === "history" && history.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearHistory}
                      className="px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-rose-500/20 border border-white/10 hover:border-rose-400/35 text-xs text-white/75 hover:text-rose-200 flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {tx("清空历史", "Clear History")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setViewMode("browse")}
                    className="px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/14 border border-white/10 text-xs text-white/80 cursor-pointer"
                  >
                    {tx("返回浏览", "Back to Browse")}
                  </button>
                </div>
              </div>

              {filteredSavedRecords.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-sm text-white/45 gap-2">
                  <span>
                    {viewMode === "favorites"
                      ? tx("还没有收藏任何 Mod，点击卡片右下角星标即可收藏。", "No favorites yet. Click the star on any mod card to save it.")
                      : tx("暂无浏览记录，点开任意 Mod 详情后会自动记录。", "No browsing history yet.")}
                  </span>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {filteredSavedRecords.map((item) => {
                    const sec = (item.section as GbSection) || "Mod";
                    const isFav = favoriteKeySet.has(savedModKey(sec, item.gb_mod_id));
                    const savedPayload: GbSavedMod = { ...item, section: sec };
                    const modDate = formatUnixDate(item.date_modified || item.date_added);

                    return (
                      <div
                        key={`${sec}:${item.gb_mod_id}`}
                        onClick={() => openDetailModal(item.gb_mod_id, sec, item)}
                        className="group rounded-2xl overflow-hidden bg-[#141824]/85 border border-white/10 hover:border-white/30 cursor-pointer transition-all hover:-translate-y-0.5 flex flex-col"
                      >
                        <div className="relative aspect-[16/10] bg-[#0e111a] overflow-hidden">
                          {item.thumbnail_url ? (
                            <img
                              src={item.thumbnail_url}
                              alt={item.name}
                              loading="lazy"
                              className={`w-full h-full object-cover transition-all duration-300 group-hover:scale-105 ${
                                item.has_nsfw && blurNsfw ? "blur-xl scale-110" : ""
                              }`}
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-xs text-white/30">
                              {tx("无预览图", "No Preview")}
                            </div>
                          )}
                          {item.has_nsfw && (
                            <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/85 text-white flex items-center gap-1">
                              <ShieldAlert className="w-2.5 h-2.5" />
                              NSFW
                            </span>
                          )}
                          {item.category_name && (
                            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] bg-black/60 backdrop-blur-md border border-white/10 text-white/90">
                              {item.category_name}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={(e) => handleToggleFavorite(savedPayload, e)}
                            title={isFav ? tx("取消收藏", "Remove from favorites") : tx("收藏", "Add to favorites")}
                            className="absolute bottom-2 right-2 w-7 h-7 rounded-full bg-black/60 backdrop-blur-md border border-white/15 flex items-center justify-center text-white/80 hover:text-amber-300 hover:border-amber-300/45 cursor-pointer transition-colors"
                          >
                            <Star className={`w-3.5 h-3.5 ${isFav ? "fill-amber-300 text-amber-300" : ""}`} />
                          </button>
                        </div>

                        <div className="p-3.5 flex-1 flex flex-col justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-semibold text-white line-clamp-1" title={item.name}>
                              {item.name}
                            </h3>
                            <p className="text-xs text-white/50 truncate mt-0.5">
                              by {item.author || tx("匿名", "Anonymous")}
                            </p>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-white/50 pt-1 border-t border-white/[0.06] gap-2">
                            <span className="truncate">
                              {viewMode === "history"
                                ? `${tx("浏览于", "Viewed")} ${formatIsoShort(item.timestamp)}`
                                : modDate
                                  ? `${tx("更新于", "Updated")} ${modDate}`
                                  : sec}
                            </span>
                            {viewMode === "history" ? (
                              <button
                                type="button"
                                onClick={(e) => handleRemoveHistoryItem(savedPayload, e)}
                                title={tx("移除此记录", "Remove")}
                                className="p-1 rounded-full hover:bg-white/10 text-white/40 hover:text-rose-300 cursor-pointer shrink-0"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            ) : (
                              <span className="flex items-center gap-1 shrink-0">
                                <Heart className="w-3 h-3 text-rose-400" />
                                {item.likes}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : listError ? (
            <div className="glass-card rounded-2xl p-6 border border-red-400/30 text-sm space-y-2 max-w-xl">
              <p className="font-semibold text-red-300">{tx("连接 GameBanana 失败", "Failed to connect to GameBanana")}</p>
              <p className="text-xs text-white/70 break-all">{listError}</p>
              <p className="text-xs text-white/50">
                {tx("如果你在本地使用了代理工具，可在「全局设置」中填入代理地址（如 http://127.0.0.1:7890）。", "If you use a local proxy, configure it in Global Settings.")}
              </p>
              <button
                onClick={fetchMods}
                className="px-4 py-1.5 rounded-full bg-white/12 hover:bg-white/20 text-xs cursor-pointer"
              >
                {tx("重试", "Retry")}
              </button>
            </div>
          ) : loadingList ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="rounded-2xl bg-white/[0.04] border border-white/10 overflow-hidden animate-pulse"
                >
                  <div className="aspect-[16/10] bg-white/[0.06]" />
                  <div className="p-3.5 space-y-2">
                    <div className="h-4 bg-white/10 rounded w-3/4" />
                    <div className="h-3 bg-white/[0.06] rounded w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-sm text-white/50 gap-2">
              <span>{tx("当前筛选条件下本页无结果", "No results on this page")}</span>
              {nsfwFilter !== "all" && !isComplete && (
                <button
                  onClick={() => setPage((p) => p + 1)}
                  className="px-4 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs text-white cursor-pointer"
                >
                  {tx("查看下一页", "Next Page")}
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filteredRecords.map((item) => {
                  const isFav = favoriteKeySet.has(savedModKey(section, item.id));
                  const favPayload: GbSavedMod = {
                    game_id: activeGame.id,
                    gb_mod_id: item.id,
                    section,
                    name: item.name,
                    author: item.author,
                    likes: item.likes,
                    views: item.views,
                    date_added: item.date_added,
                    date_modified: item.date_modified,
                    profile_url: item.profile_url,
                    thumbnail_url: item.thumbnail_url,
                    cover_url: item.cover_url,
                    category_name: item.category_name,
                    has_nsfw: item.has_nsfw,
                    timestamp: "",
                  };
                  const dateText = formatUnixDate(item.date_modified || item.date_added);

                  return (
                    <div
                      key={item.id}
                      onClick={() => openDetailModal(item.id, section, item)}
                      className="group rounded-2xl overflow-hidden bg-[#141824]/85 border border-white/10 hover:border-white/30 cursor-pointer transition-all hover:-translate-y-0.5 flex flex-col"
                    >
                      <div className="relative aspect-[16/10] bg-[#0e111a] overflow-hidden">
                        {item.thumbnail_url ? (
                          <img
                            src={item.thumbnail_url}
                            alt={item.name}
                            loading="lazy"
                            className={`w-full h-full object-cover transition-all duration-300 group-hover:scale-105 ${
                              item.has_nsfw && blurNsfw ? "blur-xl scale-110" : ""
                            }`}
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs text-white/30">
                            {tx("无预览图", "No Preview")}
                          </div>
                        )}
                        {item.has_nsfw && (
                          <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/85 text-white flex items-center gap-1">
                            <ShieldAlert className="w-2.5 h-2.5" />
                            NSFW
                          </span>
                        )}
                        {item.category_name && (
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] bg-black/60 backdrop-blur-md border border-white/10 text-white/90">
                            {item.category_name}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => handleToggleFavorite(favPayload, e)}
                          title={isFav ? tx("取消收藏", "Remove from favorites") : tx("收藏", "Add to favorites")}
                          className={`absolute bottom-2 right-2 w-7 h-7 rounded-full bg-black/60 backdrop-blur-md border flex items-center justify-center cursor-pointer transition-all ${
                            isFav
                              ? "border-amber-300/45 text-amber-300 opacity-100"
                              : "border-white/15 text-white/80 opacity-0 group-hover:opacity-100 hover:text-amber-300"
                          }`}
                        >
                          <Star className={`w-3.5 h-3.5 ${isFav ? "fill-amber-300" : ""}`} />
                        </button>
                      </div>

                      <div className="p-3.5 flex-1 flex flex-col justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-white line-clamp-1" title={item.name}>
                            {item.name}
                          </h3>
                          <p className="text-xs text-white/50 truncate mt-0.5">
                            by {item.author || tx("匿名", "Anonymous")}
                          </p>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-white/50 pt-1 border-t border-white/[0.06]">
                          <div className="flex items-center gap-3">
                            <span className="flex items-center gap-1">
                              <Heart className="w-3 h-3 text-rose-400" />
                              {item.likes}
                            </span>
                            <span className="flex items-center gap-1">
                              <Eye className="w-3 h-3" />
                              {item.views}
                            </span>
                          </div>
                          {dateText && <span className="text-[10px] text-white/40">{dateText}</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Pagination with Total Pages & Direct Jump */}
              <div className="flex items-center justify-between gap-3 flex-wrap pt-3 pb-4 border-t border-white/10 text-xs text-white/60">
                <span>
                  {tx(`第 ${page} / ${totalPages} 页`, `Page ${page} / ${totalPages}`)}
                  {totalCount > 0 ? tx(` · 共约 ${totalCount} 条结果`, ` · ~${totalCount} items`) : ""}
                </span>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => goToPage(page - 1)}
                    className="px-2.5 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/15 disabled:opacity-35 flex items-center gap-1 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    {tx("上一页", "Prev")}
                  </button>

                  {pageNumbers.map((pItem, idx) =>
                    pItem === "..." ? (
                      <span key={`ellipsis-${idx}`} className="px-1.5 text-white/35">
                        ...
                      </span>
                    ) : (
                      <button
                        key={pItem}
                        type="button"
                        onClick={() => goToPage(pItem)}
                        className={`min-w-[30px] h-[30px] px-2 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                          pItem === page
                            ? "text-black font-bold"
                            : "bg-white/[0.06] text-white/75 hover:bg-white/15 hover:text-white"
                        }`}
                        style={pItem === page ? { backgroundColor: activeGame.accent_color } : undefined}
                      >
                        {pItem}
                      </button>
                    )
                  )}

                  <button
                    type="button"
                    disabled={isComplete || page >= totalPages || records.length === 0}
                    onClick={() => goToPage(page + 1)}
                    className="px-2.5 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/15 disabled:opacity-35 flex items-center gap-1 cursor-pointer"
                  >
                    {tx("下一页", "Next")}
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>

                  {totalPages > 1 && (
                    <form onSubmit={handleJumpPageSubmit} className="flex items-center gap-1.5 ml-2">
                      <span className="text-white/45">{tx("跳至", "Go to")}</span>
                      <input
                        type="number"
                        min={1}
                        max={totalPages}
                        value={jumpPageInput}
                        onChange={(e) => setJumpPageInput(e.target.value)}
                        placeholder={String(page)}
                        className="w-14 px-2 py-1 rounded-full bg-white/[0.07] border border-white/12 text-center text-xs text-white focus:outline-none focus:border-white/35"
                      />
                      <span className="text-white/45">{tx("页", "")}</span>
                      <button
                        type="submit"
                        className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs cursor-pointer"
                      >
                        {tx("跳转", "Go")}
                      </button>
                    </form>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Wider Frosted-Glass Detail & Download Modal with Auto-Translation */}
      {(detailLoading || detail) && (
        <div
          className="fixed inset-0 z-[85] bg-black/55 backdrop-blur-md flex items-center justify-center p-5"
          onClick={() => !detailLoading && setDetail(null)}
        >
          <div
            className="w-[92vw] max-w-6xl max-h-[88vh] rounded-3xl bg-[#0e1320]/65 backdrop-blur-3xl border border-white/20 shadow-[0_28px_90px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.14)] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {detailLoading || !detail ? (
              <div className="h-80 flex flex-col items-center justify-center gap-3 text-sm text-white/70">
                <Loader2 className="w-7 h-7 animate-spin" style={{ color: activeGame.accent_color }} />
                <span>{tx("正在加载 GameBanana 详情与文件直链...", "Loading GameBanana details & download links...")}</span>
              </div>
            ) : (
              <>
                <div className="px-7 py-4 border-b border-white/12 bg-white/[0.03] flex items-center justify-between gap-4 shrink-0">
                  <div className="min-w-0 flex items-center gap-3">
                    {detail.category_icon_url && (
                      <img
                        src={detail.category_icon_url}
                        alt=""
                        className="w-9 h-9 rounded-xl object-cover bg-white/10 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <h2 className="text-base font-bold truncate">
                        {showTranslated && translatedTitle ? translatedTitle : detail.name}
                      </h2>
                      <p className="text-xs text-white/60 truncate">
                        by {detail.author || tx("匿名", "Anonymous")} · {detail.category_name || detailSection}
                        {detail.version ? ` · v${detail.version}` : ""}
                        {(detail.date_modified || detail.date_added) > 0
                          ? ` · ${tx("更新于", "Updated")} ${formatUnixDate(detail.date_modified || detail.date_added)}`
                          : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {(() => {
                      const isDetailFav = favoriteKeySet.has(savedModKey(detailSection, detail.id));
                      return (
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleFavorite({
                              game_id: activeGame.id,
                              gb_mod_id: detail.id,
                              section: detailSection,
                              name: detail.name,
                              author: detail.author,
                              likes: 0,
                              views: 0,
                              date_added: detail.date_added,
                              date_modified: detail.date_modified,
                              profile_url: detail.profile_url,
                              thumbnail_url: detail.images[0] ?? null,
                              cover_url: detail.images[0] ?? null,
                              category_name: detail.category_name,
                              has_nsfw: detail.has_nsfw,
                              timestamp: "",
                            })
                          }
                          className={`px-3 py-1.5 rounded-full text-xs flex items-center gap-1.5 border cursor-pointer transition-colors ${
                            isDetailFav
                              ? "bg-amber-400/18 border-amber-300/45 text-amber-200"
                              : "bg-white/[0.07] border-white/12 text-white/75 hover:text-white"
                          }`}
                        >
                          <Star className={`w-3.5 h-3.5 ${isDetailFav ? "fill-amber-300 text-amber-300" : ""}`} />
                          {isDetailFav ? tx("已收藏", "Favorited") : tx("收藏", "Favorite")}
                        </button>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => {
                        const next = !autoTranslate;
                        setAutoTranslate(next);
                        if (next && !translatedDesc && !translating) {
                          runTranslation(detail);
                        }
                        setShowTranslated(next);
                      }}
                      className={`px-3 py-1.5 rounded-full text-xs flex items-center gap-1.5 border cursor-pointer transition-colors ${
                        autoTranslate
                          ? "bg-sky-400/18 border-sky-300/40 text-sky-200"
                          : "bg-white/[0.07] border-white/12 text-white/70 hover:text-white"
                      }`}
                    >
                      {translating ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Languages className="w-3.5 h-3.5" />
                      )}
                      {translating ? (localProgressText || tx("翻译中...", "Translating...")) : tx("自动翻译中文", "Translate to ZH")}
                    </button>
                    <button
                      onClick={() => openExternalUrl(detail.profile_url)}
                      className="px-3.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/15 border border-white/12 text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      {tx("浏览器打开原帖", "Open Original")}
                    </button>
                    <button
                      onClick={() => setDetail(null)}
                      className="w-8 h-8 rounded-full flex items-center justify-center text-white/65 hover:text-white hover:bg-white/12 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto px-7 py-6">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
                    {/* Left: Wide Gallery & Description */}
                    <div className="lg:col-span-7 space-y-3.5">
                      <div className="aspect-[16/10] w-full rounded-2xl overflow-hidden bg-black/40 border border-white/12">
                        {detail.images[activeGalleryIdx] ? (
                          <img
                            src={detail.images[activeGalleryIdx]}
                            alt={detail.name}
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs text-white/35">
                            {tx("无预览图", "No Preview")}
                          </div>
                        )}
                      </div>

                      {detail.images.length > 1 && (
                        <div className="flex gap-2 overflow-x-auto pb-1">
                          {detail.images.map((url, idx) => (
                            <button
                              key={idx}
                              onClick={() => setActiveGalleryIdx(idx)}
                              className={`w-18 h-12 rounded-xl overflow-hidden shrink-0 border-2 cursor-pointer transition-all ${
                                idx === activeGalleryIdx
                                  ? "border-white scale-[1.03]"
                                  : "border-transparent opacity-55 hover:opacity-100"
                              }`}
                            >
                              <img src={url} alt="" className="w-full h-full object-cover" />
                            </button>
                          ))}
                        </div>
                      )}

                      {translateError && (
                        <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-400/25 text-xs flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-start gap-2 min-w-0 text-amber-200/90">
                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                            <span className="break-all">{tx("翻译未成功：", "Translation failed: ")}{translateError}</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => runTranslation(detail)}
                              className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                            >
                              {tx("重试", "Retry")}
                            </button>
                            {settings.translation_engine !== "local_model" && (
                              <button
                                type="button"
                                onClick={handleSwitchToLocalOffline}
                                className="px-2.5 py-1 rounded-full bg-sky-400/20 hover:bg-sky-400/30 border border-sky-300/35 text-sky-100 flex items-center gap-1 cursor-pointer"
                              >
                                <Cpu className="w-3 h-3" />
                                {tx("改用本地离线模型", "Use Offline Model")}
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {detail.description_text && (
                        <div className="p-4 rounded-2xl bg-white/[0.05] backdrop-blur-xl border border-white/12 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-semibold text-white/55">{tx("作者说明", "Description")}</span>
                              {translateProvider && translatedDesc && (
                                <span className="px-2 py-0.5 rounded-full bg-white/[0.06] text-[10px] text-white/45">
                                  {translateProvider}
                                </span>
                              )}
                            </div>
                            {translatedDesc && (
                              <div className="flex items-center rounded-full bg-white/[0.06] p-0.5 border border-white/10 text-[11px]">
                                <button
                                  type="button"
                                  onClick={() => setShowTranslated(true)}
                                  className={`px-2.5 py-0.5 rounded-full cursor-pointer ${
                                    showTranslated ? "bg-white/18 text-white" : "text-white/55"
                                  }`}
                                >
                                  {tx("中文译文", "ZH")}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setShowTranslated(false)}
                                  className={`px-2.5 py-0.5 rounded-full cursor-pointer ${
                                    !showTranslated ? "bg-white/18 text-white" : "text-white/55"
                                  }`}
                                >
                                  {tx("原文", "Original")}
                                </button>
                              </div>
                            )}
                          </div>
                          <div className="text-xs text-white/85 leading-relaxed whitespace-pre-wrap max-h-56 overflow-y-auto pr-1">
                            {showTranslated && translatedDesc
                              ? translatedDesc
                              : detail.description_text}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Right: Wide Frosted Downloadable Files Column */}
                    <div className="lg:col-span-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-white/80">
                          {tx(`可下载文件 (${detail.files.length})`, `Files (${detail.files.length})`)}
                        </h3>
                        <span className="text-[11px] text-white/50">
                          {tx(`自动归类入「${activeGame.name}」`, `Install into ${activeGame.name}`)}
                        </span>
                      </div>

                      {detail.files.length === 0 ? (
                        <div className="p-4 rounded-2xl bg-white/[0.05] backdrop-blur-xl border border-white/12 text-xs text-white/55">
                          {tx(
                            "该帖子暂无可直接下载的附件（可能仅提供外部网盘链接，可点右上角去原帖查看）。",
                            "No direct archive attachments found (external mirrors may be on the original page)."
                          )}
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {detail.files.map((f) => {
                            const fDesc =
                              showTranslated && translatedFileDescs[f.id]
                                ? translatedFileDescs[f.id]
                                : f.description;
                            const fileDate = formatUnixDate(f.date_added);
                            const fileDateTitle = formatUnixDateTime(f.date_added);
                            const isLatestFile =
                              detail.files.length > 1 && latestFileDate > 0 && f.date_added === latestFileDate;

                            return (
                              <div
                                key={f.id}
                                className={`p-4 rounded-2xl backdrop-blur-xl border space-y-3 ${
                                  isLatestFile
                                    ? "bg-white/[0.08] border-emerald-400/35"
                                    : "bg-white/[0.06] border-white/14"
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="flex items-start justify-between gap-2">
                                    <p className="text-xs font-semibold text-white break-all">{f.filename}</p>
                                    {isLatestFile && (
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-400/20 border border-emerald-300/40 text-emerald-200 shrink-0">
                                        {tx("最新", "Latest")}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-white/55 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                                    <span>{formatSize(f.filesize, tx("未知大小", "Unknown"))}</span>
                                    {f.version && <span>· v{f.version}</span>}
                                    <span>· {f.download_count} {tx("次下载", "downloads")}</span>
                                    {fileDate && (
                                      <span
                                        title={fileDateTitle}
                                        className="inline-flex items-center gap-1 text-white/75"
                                      >
                                        · <Calendar className="w-3 h-3 text-white/55" />
                                        {tx(`发布于 ${fileDate}`, fileDate)}
                                      </span>
                                    )}
                                  </p>
                                  {fDesc && (
                                    <p className="text-[11px] text-white/75 mt-1.5">{fDesc}</p>
                                  )}
                                </div>

                                <button
                                  onClick={() => {
                                    installGbMod(activeGame.id, detail.id, f.id, detail.name, detailSection);
                                    setDetail(null);
                                  }}
                                  className="w-full py-2.5 rounded-xl text-xs font-bold text-black flex items-center justify-center gap-1.5 cursor-pointer hover:brightness-105 transition-all"
                                  style={{ backgroundColor: activeGame.accent_color }}
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  {tx("一键下载并入库", "Download & Install")}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
