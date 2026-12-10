"use client";

import {
  ClipboardPaste,
  Compass,
  MapPin,
  MoreVertical,
  Phone,
  Satellite,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { GeoPlace } from "@/lib/geo/types";

export type ActiveTool = "wind" | "firms" | "line_verify" | null;

interface ToolsMenuProps {
  homePlace: GeoPlace | null;
  windSummaryText: string | null;
  activeHotspotAreas: number;
  firmsOk: boolean;
  onOpenTool: (tool: Exclude<ActiveTool, null>) => void;
  onOpenHomePicker: () => void;
}

export function ToolsMenu({
  homePlace,
  windSummaryText,
  activeHotspotAreas,
  firmsOk,
  onOpenTool,
  onOpenHomePicker,
}: ToolsMenuProps) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          aria-label="เปิดเมนูเครื่องมือ"
          className="min-h-[44px] h-auto px-3 py-2 rounded-xl border-border bg-surface hover:bg-muted text-ink font-bold text-sm gap-1.5 cursor-pointer shrink-0"
        >
          <MoreVertical className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
          <span>เมนู</span>
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-80 p-2">
        <DropdownMenuGroup>
          <DropdownMenuLabel>เครื่องมือ</DropdownMenuLabel>

          <DropdownMenuItem onSelect={() => onOpenTool("wind")}>
            <Compass className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-ink">เช็กทิศลมรอบบ้าน</div>
              <div className="text-xs text-ink-muted truncate">
                {windSummaryText ?? "ดูว่าควันลอยไปทางไหน พร้อมแผนที่"}
              </div>
            </div>
          </DropdownMenuItem>

          <DropdownMenuItem onSelect={() => onOpenTool("firms")}>
            <Satellite className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-ink">ตรวจจับสัญญาณไฟไหม้จากดาวเทียม</div>
              <div className="text-xs text-ink-muted">ดูสัญญาณที่ดาวเทียมจับได้ใน 24 ชม.</div>
            </div>
            {firmsOk && activeHotspotAreas > 0 && (
              <Badge className="h-auto px-2 py-0.5 text-xs font-bold bg-accent text-accent-foreground border border-primary/25 tabular-nums">
                {activeHotspotAreas}
              </Badge>
            )}
          </DropdownMenuItem>

          <DropdownMenuItem onSelect={() => onOpenTool("line_verify")}>
            <ClipboardPaste className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-ink">ตรวจข่าวไฟไหม้จากโซเชียล / แชต</div>
              <div className="text-xs text-ink-muted">ดูว่าข่าวน่าเชื่อไหม แล้วแชร์ต่อให้ครอบครัว</div>
            </div>
          </DropdownMenuItem>
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        <DropdownMenuGroup>
          <DropdownMenuLabel>บ้านและเบอร์ฉุกเฉิน</DropdownMenuLabel>

          <DropdownMenuItem onSelect={onOpenHomePicker}>
            <MapPin className="w-4 h-4 text-monitor shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-ink">เลือก หรือเปลี่ยนบ้าน</div>
              <div className="text-xs text-ink-muted truncate">
                {homePlace ? `ตอนนี้: ${homePlace.nameTh}` : "ยังไม่ได้เลือก"}
              </div>
            </div>
          </DropdownMenuItem>

          <DropdownMenuItem asChild variant="destructive">
            <a href="tel:199">
              <Phone className="w-4 h-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold tabular-nums">เบอร์ฉุกเฉิน 199 · 1784 · 1669</div>
                <div className="text-xs text-ink-muted">แตะเพื่อโทรแจ้งไฟไหม้ 199</div>
              </div>
            </a>
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
