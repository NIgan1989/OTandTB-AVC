"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";

/** Поле пароля с кнопкой «показать», чтобы на телефоне было видно, что набрано. */
export function PasswordInput({
  name, autoComplete, minLength, show, hide,
}: { name: string; autoComplete: string; minLength?: number; show: string; hide: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="pwd">
      <input type={open ? "text" : "password"} name={name} autoComplete={autoComplete} minLength={minLength} required />
      <button type="button" className="pwd-eye" onClick={() => setOpen(!open)} aria-label={open ? hide : show} title={open ? hide : show}>
        {open ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
      </button>
    </span>
  );
}
