"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/** Страницы заполнения формы: нижняя панель прячется, кнопка отправки прижимается к низу экрана. */
function isFocusPage(path: string): boolean {
  return /\/(new|import|act)$/.test(path) || path === "/ppe/issue";
}

/**
 * Центральная кнопка нижней панели зависит от раздела (концепт мобильной версии):
 * в форме это кнопка отправки, в разделе его главное действие («Добавить», «Выдать»),
 * иначе «Сообщить о нарушении». Сама кнопка страницы встаёт на место центральной,
 * поэтому действие не повторяется дважды, а нажатие и индикатор отправки работают как обычно.
 */
function pickFab() {
  const root = document.documentElement;
  const focus = root.hasAttribute("data-focus");
  const src =
    (focus ? document.querySelector<HTMLElement>("main .btn.submit") : null) ??
    (!focus ? document.querySelector<HTMLElement>("main [data-fab], main .ph-actions > a.btn:not(.ghost)") : null);
  document.querySelectorAll<HTMLElement>("[data-fab-src]").forEach((el) => {
    if (el !== src) el.removeAttribute("data-fab-src");
  });
  if (src) {
    src.setAttribute("data-fab-src", src.matches(".btn.submit") ? "submit" : "link");
    const label = src.textContent?.trim() ?? "";
    if (label && src.getAttribute("data-label") !== label) src.setAttribute("data-label", label);
    if (label && !src.getAttribute("aria-label") && src.tagName === "A") src.setAttribute("title", label);
  }
  root.toggleAttribute("data-fab", Boolean(src));
}

/** Таблицы в карточки и прокрутка ряда вкладок к активной. Можно вызывать повторно. */
function enhance() {
  document.querySelectorAll<HTMLTableElement>("main table").forEach((table) => {
    if (table.closest(".paper") || table.hasAttribute("data-keep")) return;
    const heads = Array.from(table.querySelectorAll("thead th")).map((th) => th.textContent?.trim() ?? "");
    if (heads.length === 0) return;
    table.classList.add("rt");
    table.querySelectorAll("tbody tr").forEach((tr) => {
      Array.from(tr.children).forEach((td, i) => {
        if (heads[i]) td.setAttribute("data-label", heads[i]);
        if (!td.textContent?.trim() && !td.querySelector("img,svg,input,button,select")) td.classList.add("rt-empty");
      });
    });
  });
  document.querySelectorAll<HTMLElement>(".tabs").forEach((row) => {
    const on = row.querySelector<HTMLElement>("a.on");
    if (on && row.scrollWidth > row.clientWidth) {
      row.scrollLeft = Math.max(0, on.offsetLeft - row.clientWidth / 2 + on.offsetWidth / 2);
    }
    row.classList.toggle("overflow", row.scrollWidth > row.clientWidth + 2);
  });
}

/**
 * Мелочи для телефона, которые нельзя сделать одними стилями:
 * - режим формы без нижней панели;
 * - нижняя панель прячется, пока открыта клавиатура (иначе на Android она висит над клавиатурой);
 * - таблицы превращаются в карточки: каждой ячейке подписывается название столбца;
 * - активная вкладка в прокручиваемом ряду сама доезжает до видимой области.
 */
export function MobileEnhance() {
  const path = usePathname();

  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute("data-focus", isFocusPage(path));
    enhance();
    pickFab();
  }, [path]);

  // Вкладки и страницы справочников меняют только параметры адреса, а не путь:
  // поэтому следим за содержимым страницы и обрабатываем новые таблицы и вкладки.
  useEffect(() => {
    const main = document.querySelector("main");
    if (!main) return;
    let raf = 0;
    const mo = new MutationObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        enhance();
        pickFab();
      });
    });
    mo.observe(main, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(raf);
      mo.disconnect();
    };
  }, []);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => {
      const typing = document.activeElement?.matches("input:not([type=checkbox]):not([type=radio]):not([type=file]),textarea,select");
      document.documentElement.toggleAttribute("data-kb", Boolean(typing) && window.innerHeight - vv.height > 140);
    };
    vv.addEventListener("resize", onResize);
    document.addEventListener("focusout", onResize);
    return () => {
      vv.removeEventListener("resize", onResize);
      document.removeEventListener("focusout", onResize);
    };
  }, []);

  return null;
}
