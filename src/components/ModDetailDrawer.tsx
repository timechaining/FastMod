import { AnimatePresence, motion } from "framer-motion";
import {
  ClipboardPaste,
  ExternalLink,
  FolderOpen,
  ImagePlus,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useI18n } from "../lib/i18n";
import { api, openExternalUrl, pickImageFile, toAssetUrl } from "../lib/tauri";
import { useAppStore } from "../stores/appStore";
import type { GbModSummary } from "../types";

function cleanSearchHint(name: string): string {
  return name
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\b(sfw|nsfw|fix|mod|toggle|simple|v?\d+(\.\d+)*)\b/gi, " ")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function ModDetailDrawer() {
  const { tx } = useI18n();
  const selectedModId = useAppStore((s) => s.selectedModId);
  const setSelectedModId = useAppStore((s) => s.setSelectedModId);
  const mods = useAppStore((s) => s.mods);
  const categories = useAppStore((s) => s.categories);
  const games = useAppStore((s) => s.games);
  const selectedGameId = useAppStore((s) => s.selectedGameId);
  const toggleMod = useAppStore((s) => s.toggleMod);
  const updateMod = useAppStore((s) => s.updateMod);
  const deleteMod = useAppStore((s) => s.deleteMod);
  const setModCoverFile = useAppStore((s) => s.setModCoverFile);
  const setModCoverBase64 = useAppStore((s) => s.setModCoverBase64);
  const matchOldModFromGb = useAppStore((s) => s.matchOldModFromGb);
  const pushToast = useAppStore((s) => s.pushToast);

  const mod = mods.find((m) => m.id === selectedModId) ?? null;
  const game = games.find((g) => g.id === selectedGameId) ?? null;
  const accent = game?.accent_color ?? "#D8FF2A";

  const [name, setName] = useState("");
  const [author, setAuthor] = useState("");
  const [version, setVersion] = useState("");
  const [notes, setNotes] = useState("");
  const [categoryId, setCategoryId] = useState<string>("");
  const [activeImage, setActiveImage] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [gbOpen, setGbOpen] = useState(false);
  const [gbQuery, setGbQuery] = useState("");
  const [gbSearching, setGbSearching] = useState(false);
  const [gbMatchingId, setGbMatchingId] = useState<number | null>(null);
  const [gbResults, setGbResults] = useState<GbModSummary[]>([]);

  useEffect(() => {
    if (!mod) return;
    setName(mod.name);
    setAuthor(mod.author);
    setVersion(mod.version);
    setNotes(mod.notes);
    setCategoryId(mod.category_id ?? "");
    setActiveImage(mod.cover_image ?? mod.preview_images[0] ?? null);
    setConfirmDelete(false);
    setGbOpen(false);
    setGbQuery(cleanSearchHint(mod.name));
    setGbResults([]);
  }, [mod?.id, mod?.cover_image]);

  // Support Ctrl+V pasting clipboard image as cover while drawer is open
  useEffect(() => {
    if (!mod) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (!blob) continue;
          const ext = item.type.split("/")[1] || "png";
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === "string") {
              setModCoverBase64(mod.id, reader.result, ext);
            }
          };
          reader.readAsDataURL(blob);
          e.preventDefault();
          break;
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [mod?.id, setModCoverBase64]);

  const handleSaveMeta = async () => {
    if (!mod) return;
    await updateMod(mod.id, {
      name,
      author,
      version,
      notes,
      category_id: categoryId || null,
      clear_category: !categoryId,
    });
    pushToast("success", tx("Mod 信息已更新", "Mod details updated"));
  };

  const handleSearchGbForOldMod = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!mod || !gbQuery.trim()) return;
    setGbSearching(true);
    try {
      const res = await api.gbBrowseMods(mod.game_id, null, gbQuery.trim(), "Generic_Newest", 1);
      setGbResults(res.records.slice(0, 6));
    } catch (err) {
      pushToast("error", tx(`搜索 GameBanana 失败: ${String(err)}`, `GameBanana search failed: ${String(err)}`));
    } finally {
      setGbSearching(false);
    }
  };

  return (
    <AnimatePresence>
      {mod && (
        <motion.aside
          initial={{ x: 400, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 400, opacity: 0 }}
          transition={{ type: "spring", stiffness: 320, damping: 32 }}
          className="fixed top-11 right-0 bottom-0 w-[390px] z-[60] glass-panel border-l border-white/10 flex flex-col shadow-2xl"
        >
          {/* Header */}
          <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-2">
            <span className="text-sm font-semibold truncate">{mod.name}</span>
            <button
              onClick={() => setSelectedModId(null)}
              className="w-7 h-7 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {/* Hero preview image */}
            <div className="relative aspect-[16/10] w-full rounded-xl overflow-hidden bg-black/40 border border-white/10">
              {activeImage ? (
                <img
                  src={toAssetUrl(activeImage) ?? undefined}
                  alt={mod.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-white/35 text-xs gap-2 p-4 text-center">
                  <ClipboardPaste className="w-6 h-6" />
                  <span>{tx("暂无预览图 — 可直接按 Ctrl+V 粘贴截图作为封面", "No preview — press Ctrl+V to paste screenshot as cover")}</span>
                </div>
              )}
            </div>

            {/* Thumbnail strip */}
            {mod.preview_images.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {mod.preview_images.map((img, i) => (
                  <button
                    key={i}
                    onClick={() => setActiveImage(img)}
                    className={`w-16 h-11 rounded-lg overflow-hidden shrink-0 border-2 cursor-pointer transition-all ${
                      activeImage === img ? "border-white scale-105" : "border-transparent opacity-60 hover:opacity-100"
                    }`}
                  >
                    <img
                      src={toAssetUrl(img) ?? undefined}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}

            {/* Quick actions row */}
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={async () => {
                  const p = await pickImageFile(tx("选择封面图片", "Select cover image"));
                  if (p) await setModCoverFile(mod.id, p);
                }}
                className="px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/12 border border-white/10 text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                {tx("更换封面 (支持 Ctrl+V)", "Cover (or Ctrl+V)")}
              </button>
              <button
                onClick={async () => {
                  try {
                    const p = await api.getModLibraryPath(mod.id);
                    await api.openFolder(p);
                  } catch (e) {
                    pushToast("error", String(e));
                  }
                }}
                className="px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/12 border border-white/10 text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                {tx("打开 Mod 文件夹", "Open Folder")}
              </button>
            </div>

            {/* GameBanana metadata & cover matcher for local/old mods */}
            <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next = !gbOpen;
                    setGbOpen(next);
                    if (next && gbResults.length === 0 && gbQuery.trim()) {
                      handleSearchGbForOldMod();
                    }
                  }}
                  className="text-xs font-medium text-white/85 hover:text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" style={{ color: accent }} />
                  {tx("从香蕉网匹配封面与角色分类", "Match Cover & Category on GameBanana")}
                </button>
                {mod.source_url && (
                  <button
                    type="button"
                    onClick={() => openExternalUrl(mod.source_url!)}
                    className="text-[11px] text-sky-300 hover:text-sky-200 flex items-center gap-1 cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3" />
                    {tx("原帖", "Post")}
                  </button>
                )}
              </div>

              {gbOpen && (
                <div className="space-y-2 pt-1">
                  <form onSubmit={handleSearchGbForOldMod} className="flex gap-1.5">
                    <input
                      value={gbQuery}
                      onChange={(e) => setGbQuery(e.target.value)}
                      placeholder={tx("输入 Mod 英文关键字搜索...", "Search GameBanana...")}
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-black/35 border border-white/10 text-xs focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={gbSearching}
                      className="px-2.5 py-1.5 rounded-lg bg-white/12 hover:bg-white/20 text-xs flex items-center gap-1 cursor-pointer"
                    >
                      {gbSearching ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Search className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </form>

                  {gbResults.length > 0 ? (
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                      {gbResults.map((cand) => (
                        <div
                          key={cand.id}
                          className="flex items-center gap-2.5 p-1.5 rounded-lg bg-black/30 border border-white/[0.08]"
                        >
                          <div className="w-14 h-9 rounded bg-white/5 overflow-hidden shrink-0">
                            {cand.thumbnail_url && (
                              <img
                                src={cand.thumbnail_url}
                                alt=""
                                className="w-full h-full object-cover"
                              />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-[11px] font-medium truncate">{cand.name}</p>
                            <p className="text-[10px] text-white/45 truncate">by {cand.author}</p>
                          </div>
                          <button
                            type="button"
                            disabled={gbMatchingId === cand.id}
                            onClick={async () => {
                              setGbMatchingId(cand.id);
                              await matchOldModFromGb(mod.id, cand.id);
                              setGbMatchingId(null);
                              setGbOpen(false);
                            }}
                            className="px-2 py-1 rounded-md text-[10px] font-semibold text-black shrink-0 cursor-pointer disabled:opacity-50"
                            style={{ backgroundColor: accent }}
                          >
                            {gbMatchingId === cand.id ? tx("拉取中", "Applying") : tx("应用", "Apply")}
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    !gbSearching && (
                      <p className="text-[11px] text-white/45">{tx("可删减关键字后点搜索按钮查找候选条目", "Trim keywords and click search to find matches")}</p>
                    )
                  )}
                </div>
              )}
            </div>

            {/* Enable / Disable big switch */}
            <button
              onClick={() => toggleMod(mod.id, !mod.enabled)}
              className="w-full py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer"
              style={{
                backgroundColor: mod.enabled ? "rgba(255,255,255,0.1)" : accent,
                color: mod.enabled ? "#fff" : "#000",
              }}
            >
              {mod.enabled ? tx("禁用并从游戏目录撤回", "Disable & Undeploy") : tx("立即启用并部署", "Enable & Deploy")}
            </button>

            {/* Editable metadata */}
            <div className="space-y-3 pt-2 border-t border-white/10">
              <div>
                <label className="block text-xs text-white/55 mb-1">{tx("显示名称", "Display Name")}</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-sm focus:outline-none focus:border-white/35"
                />
              </div>

              <div>
                <label className="block text-xs text-white/55 mb-1">{tx("所属分类 / 角色组", "Category / Character")}</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#161a26] border border-white/10 text-sm focus:outline-none focus:border-white/35"
                >
                  <option value="">{tx("未分类", "Uncategorized")}</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.exclusive ? tx("(互斥)", "(Exclusive)") : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs text-white/55 mb-1">{tx("作者", "Author")}</label>
                  <input
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    placeholder={tx("可选", "Optional")}
                    className="w-full px-3 py-1.5 rounded-xl bg-white/[0.06] border border-white/10 text-xs focus:outline-none focus:border-white/35"
                  />
                </div>
                <div>
                  <label className="block text-xs text-white/55 mb-1">{tx("版本", "Version")}</label>
                  <input
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    placeholder="1.0"
                    className="w-full px-3 py-1.5 rounded-xl bg-white/[0.06] border border-white/10 text-xs focus:outline-none focus:border-white/35"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-white/55 mb-1">{tx("备注 / 快捷键说明", "Notes / Keybinds")}</label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={tx("记录切换快捷键或注意事项...", "Notes or toggle keybinds...")}
                  className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-xs focus:outline-none focus:border-white/35 resize-none"
                />
              </div>

              <button
                onClick={handleSaveMeta}
                className="w-full py-2 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-semibold cursor-pointer transition-colors"
              >
                {tx("保存修改", "Save Changes")}
              </button>
            </div>
          </div>

          {/* Delete footer */}
          <div className="px-5 py-3 border-t border-white/10 flex items-center justify-between">
            <span className="text-[11px] text-white/40 truncate max-w-[180px]">
              {mod.deployed_name ? `${tx("映射", "Link")}: ${mod.deployed_name}` : tx("未部署到游戏", "Not deployed")}
            </span>
            {confirmDelete ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/18 text-xs text-white/80 cursor-pointer"
                >
                  {tx("取消", "Cancel")}
                </button>
                <button
                  type="button"
                  onClick={() => deleteMod(mod.id)}
                  className="px-3 py-1.5 rounded-xl bg-red-500 hover:bg-red-600 text-xs font-semibold text-white cursor-pointer"
                >
                  {tx("确认删除", "Delete")}
                </button>
              </div>
            ) : (
              <button
                onClick={() => setConfirmDelete(true)}
                className="px-2.5 py-1.5 rounded-xl text-xs text-red-400 hover:bg-red-500/15 flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {tx("删除", "Delete")}
              </button>
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
