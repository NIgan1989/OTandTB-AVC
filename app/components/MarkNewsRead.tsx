"use client";

import { useEffect } from "react";
import { readNewsAction } from "@/app/actions";

/** Отмечает показанные публикации прочитанными через пару секунд после открытия ленты: метка «Новое» успевает быть замеченной. */
export function MarkNewsRead({ ids }: { ids: number[] }) {
  const key = ids.join(",");
  useEffect(() => {
    if (!key) return;
    const timer = setTimeout(() => {
      const fd = new FormData();
      for (const id of key.split(",")) fd.append("id", id);
      readNewsAction(fd).catch(() => {});
    }, 2500);
    return () => clearTimeout(timer);
  }, [key]);
  return null;
}
