import { useState } from "react";
import { cx } from "../lib/format";
import { PLATFORMS } from "../lib/platforms";
import { useSource, type RailSource } from "../lib/sources";
import type { MediaType, PlatformId } from "../lib/types";
import { CardSkeleton, Top10Card } from "./Cards";
import { Rail } from "./Rail";

export function Top10Module({
  fixedPlatform,
  kids,
}: {
  fixedPlatform?: PlatformId;
  kids?: boolean;
}) {
  const [type, setType] = useState<MediaType>(fixedPlatform ? "series" : "movie");
  const source: RailSource = fixedPlatform
    ? { kind: "platform", platform: fixedPlatform, type }
    : { kind: "catalog", query: kids ? { type, genre: "Animation" } : { type } };
  const { items, loading } = useSource(source);
  const top = items.slice(0, 10);
  const where = fixedPlatform ? `en ${PLATFORMS[fixedPlatform].name}` : "hoy";

  return (
    <Rail
      eyebrow="Ranking Zenova"
      title={`Top 10 ${type === "movie" ? "películas" : "series"} ${where}`}
      aside={
        <div className="material flex shrink-0 items-center gap-0.5 rounded-full p-1">
          {(["movie", "series"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setType(t)}
              aria-pressed={type === t}
              className={cx(
                "h-8 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[12.5px] font-medium transition-colors duration-200 md:text-[13px]",
                type === t ? "bg-fg text-ink" : "text-muted hover:text-fg",
              )}
            >
              {t === "movie" ? "Películas" : "Series"}
            </button>
          ))}
        </div>
      }
    >
      {loading && !top.length
        ? Array.from({ length: 7 }, (_, i) => <CardSkeleton key={`sk${i}`} variant="poster" />)
        : top.map((item, i) => <Top10Card key={`${type}-${item.id}`} item={item} rank={i + 1} />)}
    </Rail>
  );
}
