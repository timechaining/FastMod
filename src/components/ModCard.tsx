import { motion } from "framer-motion";
import { FolderOpen, ImageOff, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useState, type MouseEvent } from "react";
import { useI18n } from "../lib/i18n";
import { toAssetUrl } from "../lib/tauri";
import type { ModItem } from "../types";

interface ModCardProps {
  mod: ModItem;
  categoryName: string;
  accentColor: string;
  selected: boolean;
  onSelect: () => void;
  onToggle: (enabled: boolean) => void;
  onDelete: () => Promise<void> | void;
  onOpenFolder: () => void;
  onContextMenu?: (e: MouseEvent) => void;
}

export function ModCard({
  mod,
  categoryName,
  accentColor,
  selected,
  onSelect,
  onToggle,
  onDelete,
  onOpenFolder,
  onContextMenu,
}: ModCardProps) {
  const { tx } = useI18n();
  const coverUrl = toAssetUrl(mod.cover_image);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    if (!confirmingDelete) return;
    const timer = window.setTimeout(() => setConfirmingDelete(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmingDelete]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      onClick={onSelect}
      onContextMenu={onContextMenu}
      className={`group relative rounded-2xl overflow-hidden cursor-pointer transition-[border-color,box-shadow,transform] duration-200 border bg-[#141824]/85 hover:-translate-y-0.5 ${
        selected ? "ring-2 ring-white/40" : ""
      }`}
      style={{
        borderColor: mod.enabled ? `${accentColor}99` : "rgba(255,255,255,0.09)",
        boxShadow: mod.enabled ? `0 8px 28px -10px ${accentColor}55` : undefined,
      }}
    >
      {/* Cover media 16:10 */}
      <div className="relative aspect-[16/10] w-full bg-[#0e111a] overflow-hidden">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={mod.name}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-white/30 bg-gradient-to-br from-white/[0.03] to-transparent">
            <ImageOff className="w-7 h-7" />
            <span className="text-[11px]">{tx("点开右侧可 Ctrl+V 贴封面", "Open details to paste cover (Ctrl+V)")}</span>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-[#141824] via-transparent to-black/25 pointer-events-none" />

        {/* Category pill */}
        <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-black/55 backdrop-blur-md border border-white/10 text-white/90">
          {categoryName}
        </span>

        {/* Active badge */}
        {mod.enabled && (
          <span
            className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full text-[10px] font-bold text-black flex items-center gap-1 shadow"
            style={{ backgroundColor: accentColor }}
          >
            <Sparkles className="w-2.5 h-2.5" />
            {tx("已启用", "Active")}
          </span>
        )}

        {/* Hover quick actions (bottom-right of cover) */}
        {!confirmingDelete && (
          <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenFolder();
              }}
              title={tx("打开 Mod 文件夹", "Open Mod folder")}
              className="w-7 h-7 rounded-full bg-black/60 hover:bg-white/20 backdrop-blur-md border border-white/15 text-white/80 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <FolderOpen className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setConfirmingDelete(true);
              }}
              title={tx("删除此 Mod", "Delete Mod")}
              className="w-7 h-7 rounded-full bg-black/60 hover:bg-red-500/85 backdrop-blur-md border border-white/15 text-white/80 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Frosted delete confirmation overlay */}
        {confirmingDelete && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-0 z-10 bg-black/75 backdrop-blur-md flex flex-col items-center justify-center gap-2.5 p-3 text-center"
          >
            <div>
              <p className="text-xs font-semibold text-white">{tx("彻底删除此 Mod？", "Delete this Mod?")}</p>
              <p className="text-[10px] text-white/60 mt-0.5">{tx("将自动撤回并删除本地托管文件", "Will undeploy and delete local files")}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setConfirmingDelete(false);
                }}
                className="px-3 py-1 rounded-full bg-white/15 hover:bg-white/25 text-xs text-white cursor-pointer transition-colors"
              >
                {tx("取消", "Cancel")}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setConfirmingDelete(false);
                  onDelete();
                }}
                className="px-3 py-1 rounded-full bg-red-500 hover:bg-red-600 text-xs font-semibold text-white cursor-pointer transition-colors"
              >
                {tx("确认删除", "Delete")}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Footer info & toggle */}
      <div className="p-3.5 flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-white truncate" title={mod.name}>
            {mod.name}
          </h3>
          <p className="text-xs text-white/45 truncate mt-0.5">
            {mod.author ? `by ${mod.author}` : tx("本地导入", "Local")}
            {mod.version ? ` · v${mod.version}` : ""}
          </p>
        </div>

        {/* GPU-composited Toggle switch */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggle(!mod.enabled);
          }}
          title={mod.enabled ? tx("点击禁用并撤回", "Click to disable") : tx("点击启用", "Click to enable")}
          className="relative w-11 h-6 p-0.5 rounded-full transition-colors duration-200 shrink-0 cursor-pointer border border-white/10 flex items-center"
          style={{
            backgroundColor: mod.enabled ? accentColor : "rgba(255,255,255,0.12)",
          }}
        >
          <span
            className={`w-4.5 h-4.5 rounded-full transition-transform duration-200 ease-out shadow will-change-transform ${
              mod.enabled ? "translate-x-5 bg-black" : "translate-x-0 bg-white"
            }`}
          />
        </button>
      </div>
    </motion.div>
  );
}
