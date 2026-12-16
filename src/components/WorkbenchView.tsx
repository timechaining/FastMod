import { AnimatePresence } from "framer-motion";
import {
  ArrowUp,
  BookmarkPlus,
  ChevronDown,
  ChevronRight,
  FolderDown,
  FolderOpen,
  FolderPlus,
  Globe,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  Power,
  PowerOff,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../lib/i18n";
import { api, pickModArchives, pickModFolders } from "../lib/tauri";
import { useAppStore } from "../stores/appStore";
import type { Game, ModItem } from "../types";
import { LaunchButton } from "./LaunchButton";
import { ModCard } from "./ModCard";

interface WorkbenchViewProps {
  game: Game;
}

export function WorkbenchView({ game }: WorkbenchViewProps) {
  const { tx, formatGroupName, formatGameName } = useI18n();
  const categories = useAppStore((s) => s.categories);
  const mods = useAppStore((s) => s.mods);
  const presets = useAppStore((s) => s.presets);
  const syncingCategories = useAppStore((s) => s.syncingCategories);
  const unmanagedModNames = useAppStore((s) => s.unmanagedModNames);
  const runningGames = useAppStore((s) => s.runningGames);
  const selectedCategoryId = useAppStore((s) => s.selectedCategoryId);
  const statusFilter = useAppStore((s) => s.statusFilter);
  const searchQuery = useAppStore((s) => s.searchQuery);
  const selectedModId = useAppStore((s) => s.selectedModId);

  const setStageView = useAppStore((s) => s.setStageView);
  const openHub = useAppStore((s) => s.openHub);
  const setSelectedCategoryId = useAppStore((s) => s.setSelectedCategoryId);
  const setStatusFilter = useAppStore((s) => s.setStatusFilter);
  const setSearchQuery = useAppStore((s) => s.setSearchQuery);
  const setSelectedModId = useAppStore((s) => s.setSelectedModId);
  const toggleMod = useAppStore((s) => s.toggleMod);
  const deleteMod = useAppStore((s) => s.deleteMod);
  const disableAllMods = useAppStore((s) => s.disableAllMods);
  const pushToast = useAppStore((s) => s.pushToast);
  const addCategory = useAppStore((s) => s.addCategory);
  const toggleCategoryExclusive = useAppStore((s) => s.toggleCategoryExclusive);
  const removeCategory = useAppStore((s) => s.removeCategory);
  const syncGbCategories = useAppStore((s) => s.syncGbCategories);
  const importModsFromPaths = useAppStore((s) => s.importModsFromPaths);
  const takeoverExistingModsDir = useAppStore((s) => s.takeoverExistingModsDir);
  const launchActiveGame = useAppStore((s) => s.launchActiveGame);
  const saveCurrentPreset = useAppStore((s) => s.saveCurrentPreset);
  const applyPreset = useAppStore((s) => s.applyPreset);
  const deletePreset = useAppStore((s) => s.deletePreset);

  const scrollRef = useRef<HTMLDivElement>(null);
  const topWheelAccumulator = useRef(0);

  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [newCatExclusive, setNewCatExclusive] = useState(true);
  const [catQuery, setCatQuery] = useState("");
  const [onlyNonEmptyCats, setOnlyNonEmptyCats] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({
    "邦布": true,
  });

  const [newPresetOpen, setNewPresetOpen] = useState(false);
  const [newPresetName, setNewPresetName] = useState("");
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    mod: ModItem;
  } | null>(null);
  const [contextConfirmDelete, setContextConfirmDelete] = useState(false);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => {
      setContextMenu(null);
      setContextConfirmDelete(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("click", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [contextMenu]);

  const handleOpenModFolder = async (modId: string) => {
    try {
      const p = await api.getModLibraryPath(modId);
      await api.openFolder(p);
    } catch (e) {
      pushToast("error", String(e));
    }
  };

  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) map.set(c.id, c.name);
    return map;
  }, [categories]);

  const categoryCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of mods) {
      if (m.category_id) {
        map.set(m.category_id, (map.get(m.category_id) ?? 0) + 1);
      }
    }
    return map;
  }, [mods]);

  const visibleCategories = useMemo(() => {
    const q = catQuery.trim().toLowerCase();
    return categories.filter((c) => {
      const count = categoryCountMap.get(c.id) ?? 0;
      if (onlyNonEmptyCats && c.name !== "未分类" && count === 0) return false;
      if (q && !c.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [categories, categoryCountMap, catQuery, onlyNonEmptyCats]);

  const uncategorizedCat = useMemo(
    () => visibleCategories.find((c) => c.name === "未分类") ?? null,
    [visibleCategories]
  );

  const groupedCategories = useMemo(() => {
    const groupMap = new Map<string, typeof visibleCategories>();
    const sortGroupItems = (arr: typeof visibleCategories) =>
      [...arr].sort((a, b) => {
        const ca = categoryCountMap.get(a.id) ?? 0;
        const cb = categoryCountMap.get(b.id) ?? 0;
        if (ca !== cb && (ca === 0 || cb === 0)) return cb - ca;
        return a.name.localeCompare(b.name, "zh-CN");
      });

    for (const c of visibleCategories) {
      if (c.name === "未分类") continue;
      const gName = c.group_name || "自定义 / 其他";
      const list = groupMap.get(gName) ?? [];
      list.push(c);
      groupMap.set(gName, list);
    }

    const orderedKeys = ["角色", "功能与界面", "自定义 / 其他", "邦布"];
    const sections: Array<{ group: string; items: typeof visibleCategories }> = [];
    for (const key of orderedKeys) {
      const items = groupMap.get(key);
      if (items && items.length > 0) {
        sections.push({ group: key, items: sortGroupItems(items) });
        groupMap.delete(key);
      }
    }
    for (const [key, items] of groupMap.entries()) {
      sections.push({ group: key, items: sortGroupItems(items) });
    }
    return sections;
  }, [visibleCategories, categoryCountMap]);

  const filteredMods = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mods.filter((m) => {
      if (selectedCategoryId && m.category_id !== selectedCategoryId) return false;
      if (statusFilter === "enabled" && !m.enabled) return false;
      if (statusFilter === "disabled" && m.enabled) return false;
      if (q) {
        const hay = `${m.name} ${m.author} ${m.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [mods, selectedCategoryId, statusFilter, searchQuery]);

  const enabledCount = mods.filter((m) => m.enabled).length;

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el) return;
    if (el.scrollTop <= 0 && e.deltaY < 0) {
      topWheelAccumulator.current += Math.abs(e.deltaY);
      if (topWheelAccumulator.current > 110) {
        topWheelAccumulator.current = 0;
        setStageView("hero");
      }
    } else {
      topWheelAccumulator.current = 0;
    }
  };

  return (
    <div className="w-full h-full flex flex-col pt-11 bg-[#0b0d13]/75 backdrop-blur-2xl">
      {/* Sticky Top Action Bar */}
      <header className="px-6 py-3 border-b border-white/10 flex items-center justify-between gap-4 shrink-0 bg-[#0d1018]/65 backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setStageView("hero")}
            className="px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/15 border border-white/10 text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <ArrowUp className="w-3.5 h-3.5" />
            {tx("启动页", "Hero")}
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm">{formatGameName(game)}</span>
              <span className="text-xs text-white/50">
                {enabledCount}/{mods.length} {tx("已启用", "active")}
              </span>
            </div>
          </div>
        </div>

        {/* Search + Filter */}
        <div className="flex items-center gap-2.5 flex-1 max-w-xl">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-white/40 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tx("搜索 Mod 名称、作者、备注...", "Search mods, authors, notes...")}
              className="w-full pl-8 pr-3 py-1.5 rounded-full bg-white/[0.07] border border-white/10 text-xs focus:outline-none focus:border-white/30"
            />
          </div>
          <div className="flex items-center rounded-full bg-white/[0.06] p-0.5 border border-white/10 text-xs">
            {(
              [
                ["all", tx("全部", "All")],
                ["enabled", tx("已启用", "Active")],
                ["disabled", tx("未启用", "Disabled")],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setStatusFilter(k)}
                className={`px-2.5 py-1 rounded-full transition-colors cursor-pointer ${
                  statusFilter === k ? "bg-white/15 text-white font-medium" : "text-white/55 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => openHub("discover", game.id)}
            className="px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/15 border border-white/10 text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5" />
            {tx("逛香蕉网", "GameBanana")}
          </button>
          <button
            onClick={async () => {
              const paths = await pickModArchives();
              if (paths.length) await importModsFromPaths(paths);
            }}
            className="px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/15 border border-white/10 text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {tx("导入压缩包", "Import Archive")}
          </button>
          <button
            onClick={async () => {
              const paths = await pickModFolders();
              if (paths.length) await importModsFromPaths(paths);
            }}
            className="px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/15 border border-white/10 text-xs flex items-center gap-1.5 cursor-pointer"
            title={tx("导入 Mod 文件夹", "Import Mod Folders")}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            {tx("文件夹", "Folder")}
          </button>
          <button
            onClick={disableAllMods}
            title={tx("一键全部禁用", "Disable All Mods")}
            className="px-2.5 py-1.5 rounded-full bg-white/[0.06] hover:bg-red-500/25 border border-white/10 text-xs text-white/75 hover:text-red-200 cursor-pointer"
          >
            <PowerOff className="w-3.5 h-3.5" />
          </button>
          <LaunchButton
            size="mini"
            buttonStyle={game.button_style}
            accentColor={game.accent_color}
            isRunning={Boolean(runningGames[game.id])}
            onClick={launchActiveGame}
          />
        </div>
      </header>

      {/* Body: Left Categories/Presets + Right Cards Grid */}
      <div className="flex-1 flex min-h-0">
        {/* Category & Preset Sidebar */}
        <aside className="w-60 shrink-0 border-r border-white/10 p-3 flex flex-col gap-2.5 overflow-hidden bg-black/20">
          <div className="flex items-center justify-between px-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-white/45">
              {tx("角色 / 分类", "Categories")} ({categories.length})
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={syncGbCategories}
                disabled={syncingCategories}
                title={tx("从 GameBanana 同步全部角色分类与头像图标", "Sync categories & character icons from GameBanana")}
                className="px-2 h-6 rounded-lg bg-white/[0.07] hover:bg-white/15 border border-white/10 flex items-center gap-1 text-[11px] text-white/80 hover:text-white cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${syncingCategories ? "animate-spin" : ""}`} />
                {tx("同步 GB", "Sync GB")}
              </button>
              <button
                onClick={() => setNewCatOpen((v) => !v)}
                title={tx("手动新建分类", "Add category")}
                className="w-6 h-6 rounded-lg hover:bg-white/10 flex items-center justify-center text-white/70 hover:text-white cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {categories.length > 6 && (
            <div className="flex items-center gap-1.5 px-1">
              <input
                value={catQuery}
                onChange={(e) => setCatQuery(e.target.value)}
                placeholder={tx("筛选角色...", "Filter...")}
                className="flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] focus:outline-none focus:border-white/25"
              />
              <button
                type="button"
                onClick={() => setOnlyNonEmptyCats((v) => !v)}
                title={tx("只看有 Mod 的分组", "Show only non-empty categories")}
                className={`px-2 py-1 rounded-lg text-[10px] border cursor-pointer shrink-0 transition-colors ${
                  onlyNonEmptyCats
                    ? "bg-white/18 border-white/30 text-white"
                    : "bg-white/[0.04] border-white/10 text-white/55 hover:text-white"
                }`}
              >
                {tx("有Mod", "Used")}
              </button>
            </div>
          )}

          {newCatOpen && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newCatName.trim()) return;
                await addCategory(newCatName.trim(), newCatExclusive);
                setNewCatName("");
                setNewCatOpen(false);
              }}
              className="p-2.5 rounded-xl bg-white/[0.06] border border-white/10 space-y-2"
            >
              <input
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder={tx("分类/角色名...", "Category name...")}
                autoFocus
                className="w-full px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/10 text-xs focus:outline-none"
              />
              <label className="flex items-center gap-1.5 text-[11px] text-white/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newCatExclusive}
                  onChange={(e) => setNewCatExclusive(e.target.checked)}
                />
                {tx("同组单选互斥 (防打架)", "Exclusive group (1 active)")}
              </label>
              <button
                type="submit"
                className="w-full py-1 rounded-lg text-xs font-semibold text-black cursor-pointer"
                style={{ backgroundColor: game.accent_color }}
              >
                {tx("添加", "Add")}
              </button>
            </form>
          )}

          <div className="flex-1 overflow-y-auto space-y-1 pr-0.5 min-h-0">
            <button
              onClick={() => setSelectedCategoryId(null)}
              className={`w-full px-3 py-2 rounded-xl text-xs flex items-center justify-between cursor-pointer transition-colors ${
                selectedCategoryId === null
                  ? "bg-white/15 text-white font-semibold"
                  : "text-white/70 hover:bg-white/[0.07]"
              }`}
            >
              <span>{tx("全部 Mod", "All Mods")}</span>
              <span className="text-[11px] text-white/45">{mods.length}</span>
            </button>

            {uncategorizedCat && (() => {
              const cat = uncategorizedCat;
              const active = selectedCategoryId === cat.id;
              const count = categoryCountMap.get(cat.id) ?? 0;
              return (
                <div
                  key={cat.id}
                  className={`group flex items-center gap-1.5 rounded-xl px-2 py-1.5 transition-colors ${
                    active ? "bg-white/15 text-white" : "text-white/70 hover:bg-white/[0.07]"
                  }`}
                >
                  <button
                    onClick={() => setSelectedCategoryId(cat.id)}
                    className="flex-1 min-w-0 flex items-center gap-2 text-left text-xs cursor-pointer py-0.5"
                  >
                    <span className="truncate">{formatGroupName(cat.name)}</span>
                  </button>
                  <span className="text-[11px] text-white/40 min-w-[16px] text-right">{count}</span>
                </div>
              );
            })()}

            {groupedCategories.map(({ group, items }) => {
              const isSearching = Boolean(catQuery.trim()) || onlyNonEmptyCats;
              const isCollapsed = !isSearching && Boolean(collapsedGroups[group]);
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
                      {items.map((cat) => {
                        const active = selectedCategoryId === cat.id;
                        const count = categoryCountMap.get(cat.id) ?? 0;
                        return (
                          <div
                            key={cat.id}
                            className={`group flex items-center gap-1.5 rounded-xl px-2 py-1.5 transition-colors ${
                              active ? "bg-white/15 text-white" : "text-white/70 hover:bg-white/[0.07]"
                            }`}
                          >
                            <button
                              onClick={() => setSelectedCategoryId(cat.id)}
                              className="flex-1 min-w-0 flex items-center gap-2 text-left text-xs cursor-pointer py-0.5"
                              title={cat.name}
                            >
                              {cat.icon_url && (
                                <img
                                  src={cat.icon_url}
                                  alt=""
                                  loading="lazy"
                                  className="w-5 h-5 rounded-md object-cover bg-white/10 shrink-0"
                                />
                              )}
                              <span className="truncate">{cat.name}</span>
                            </button>

                            <button
                              onClick={() => toggleCategoryExclusive(cat)}
                              title={
                                cat.exclusive
                                  ? tx("已开启同组单选互斥（点击切换）", "Exclusive enabled (click to toggle)")
                                  : tx("未开启互斥（点击开启）", "Not exclusive (click to enable)")
                              }
                              className={`p-1 rounded-md cursor-pointer transition-colors ${
                                cat.exclusive
                                  ? "text-amber-300 hover:bg-amber-400/15"
                                  : "text-white/30 hover:text-white/70"
                              }`}
                            >
                              {cat.exclusive ? (
                                <Lock className="w-3 h-3" />
                              ) : (
                                <LockOpen className="w-3 h-3" />
                              )}
                            </button>

                            <button
                              onClick={() => removeCategory(cat.id)}
                              title={tx("删除分类", "Delete category")}
                              className="hidden group-hover:flex p-1 rounded-md text-white/35 hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>

                            <span className="text-[11px] text-white/40 min-w-[16px] text-right">
                              {count}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Presets section */}
          <div className="pt-3 border-t border-white/10 space-y-2 shrink-0">
            <div className="flex items-center justify-between px-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-white/45">
                {tx("搭配预设", "Presets")}
              </span>
              <button
                onClick={() => setNewPresetOpen((v) => !v)}
                title={tx("将当前已启用 Mod 保存为预设", "Save current enabled mods as preset")}
                className="w-6 h-6 rounded-lg hover:bg-white/10 flex items-center justify-center text-white/70 hover:text-white cursor-pointer"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
              </button>
            </div>

            {newPresetOpen && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newPresetName.trim()) return;
                  await saveCurrentPreset(newPresetName.trim());
                  setNewPresetName("");
                  setNewPresetOpen(false);
                }}
                className="p-2 rounded-xl bg-white/[0.06] border border-white/10 space-y-1.5"
              >
                <input
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  placeholder={tx("预设名（如：日常套）", "Preset name...")}
                  autoFocus
                  className="w-full px-2 py-1 rounded-lg bg-black/30 border border-white/10 text-xs focus:outline-none"
                />
                <button
                  type="submit"
                  className="w-full py-1 rounded-lg text-xs font-semibold text-black cursor-pointer"
                  style={{ backgroundColor: game.accent_color }}
                >
                  {tx(`保存当前 (${enabledCount})`, `Save (${enabledCount})`)}
                </button>
              </form>
            )}

            <div className="space-y-1">
              {presets.length === 0 ? (
                <p className="text-[11px] text-white/35 px-1.5">{tx("暂无预设，点击右上角保存当前搭配", "No presets yet")}</p>
              ) : (
                presets.map((p) => (
                  <div
                    key={p.id}
                    className="group flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/10 text-xs"
                  >
                    <button
                      onClick={() => applyPreset(p.id)}
                      className="flex-1 text-left truncate cursor-pointer text-white/85"
                      title={tx(`点击切换到预设「${p.name}」(${p.mod_ids.length}个)`, `Switch to preset "${p.name}" (${p.mod_ids.length} mods)`)}
                    >
                      {p.name}
                    </button>
                    <button
                      onClick={() => deletePreset(p.id)}
                      className="hidden group-hover:flex text-white/35 hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>

        {/* Mod Cards Grid */}
        <div
          ref={scrollRef}
          onWheel={handleWheel}
          className="flex-1 overflow-y-auto p-6"
        >
          {unmanagedModNames.length > 0 && (
            <div className="mb-4 px-4 py-3 rounded-2xl bg-emerald-500/12 border border-emerald-400/30 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-emerald-200">
                  {tx(`在目标 Mods 目录中检测到 ${unmanagedModNames.length} 个未托管 Mod`, `Detected ${unmanagedModNames.length} unmanaged mods in target directory`)}
                </p>
                <p className="text-[11px] text-emerald-200/70 truncate mt-0.5">
                  {unmanagedModNames.slice(0, 6).join(" · ")}
                  {unmanagedModNames.length > 6 ? tx(` 等 ${unmanagedModNames.length} 项`, ` + ${unmanagedModNames.length - 6} more`) : ""}
                </p>
              </div>
              <button
                onClick={takeoverExistingModsDir}
                className="px-4 py-1.5 rounded-full bg-emerald-400 hover:brightness-105 text-black text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <FolderDown className="w-3.5 h-3.5" />
                {tx("一键识别并接管", "Adopt All")}
              </button>
            </div>
          )}

          {filteredMods.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center gap-3 text-white/50">
              <div className="w-16 h-16 rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-center">
                <Plus className="w-7 h-7 text-white/40" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-white/80">
                  {mods.length === 0 ? tx("还没有导入任何 Mod", "No mods imported yet") : tx("当前筛选条件下没有 Mod", "No mods match current filter")}
                </p>
                <p className="text-xs text-white/45">
                  {tx("直接将 .zip / .7z / .rar / .pak 或 Mod 文件夹拖进窗口，或点击右上角导入", "Drop .zip / .7z / .rar / .pak archives or folders here to import")}
                </p>
              </div>
              {unmanagedModNames.length > 0 && (
                <button
                  onClick={takeoverExistingModsDir}
                  className="mt-1 px-5 py-2 rounded-full bg-emerald-400 hover:brightness-105 text-black text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <FolderDown className="w-4 h-4" />
                  {tx(`一键识别目标目录中的 ${unmanagedModNames.length} 个现有 Mod`, `Adopt ${unmanagedModNames.length} existing mods`)}
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 pb-10">
              <AnimatePresence>
                {filteredMods.map((mod) => (
                  <ModCard
                    key={mod.id}
                    mod={mod}
                    categoryName={
                      formatGroupName((mod.category_id && categoryNameMap.get(mod.category_id)) || "未分类")
                    }
                    accentColor={game.accent_color}
                    selected={selectedModId === mod.id}
                    onSelect={() => setSelectedModId(mod.id)}
                    onToggle={(enabled) => toggleMod(mod.id, enabled)}
                    onDelete={() => deleteMod(mod.id)}
                    onOpenFolder={() => handleOpenModFolder(mod.id)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextConfirmDelete(false);
                      setContextMenu({
                        x: Math.min(e.clientX, window.innerWidth - 200),
                        y: Math.min(e.clientY, window.innerHeight - 210),
                        mod,
                      });
                    }}
                  />
                ))}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>

      {/* Right-click frosted context menu */}
      {contextMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="fixed z-[80] w-48 p-1.5 rounded-2xl bg-[#121622]/90 backdrop-blur-2xl border border-white/15 shadow-2xl text-xs space-y-0.5"
        >
          <button
            type="button"
            onClick={() => {
              const target = contextMenu.mod;
              setContextMenu(null);
              toggleMod(target.id, !target.enabled);
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-white/90 flex items-center gap-2 text-left cursor-pointer"
          >
            <Power className="w-3.5 h-3.5 text-white/65" />
            {contextMenu.mod.enabled ? tx("禁用此 Mod", "Disable Mod") : tx("启用此 Mod", "Enable Mod")}
          </button>
          <button
            type="button"
            onClick={() => {
              const target = contextMenu.mod;
              setContextMenu(null);
              setSelectedModId(target.id);
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-white/90 flex items-center gap-2 text-left cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5 text-white/65" />
            {tx("编辑详情与封面", "Edit Details & Cover")}
          </button>
          <button
            type="button"
            onClick={() => {
              const target = contextMenu.mod;
              setContextMenu(null);
              handleOpenModFolder(target.id);
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-white/90 flex items-center gap-2 text-left cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-white/65" />
            {tx("打开 Mod 文件夹", "Open Mod Folder")}
          </button>
          <div className="my-1 border-t border-white/10" />
          <button
            type="button"
            onClick={() => {
              if (!contextConfirmDelete) {
                setContextConfirmDelete(true);
                return;
              }
              const target = contextMenu.mod;
              setContextMenu(null);
              setContextConfirmDelete(false);
              deleteMod(target.id);
            }}
            className={`w-full px-3 py-2 rounded-xl flex items-center gap-2 text-left cursor-pointer transition-colors ${
              contextConfirmDelete
                ? "bg-red-500 text-white font-semibold"
                : "text-red-400 hover:bg-red-500/15"
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            {contextConfirmDelete ? tx("再次点击确认删除", "Click again to delete") : tx("删除 Mod", "Delete Mod")}
          </button>
        </div>
      )}
    </div>
  );
}
