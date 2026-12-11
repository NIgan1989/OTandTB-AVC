"use client";

import { useState } from "react";

export interface PickOrg { id: number; name: string; group: string; roles: { value: string; label: string }[] }

/** Выбор организации и роли: список ролей зависит от вида организации. */
export function OrgRolePicker({
  orgs, orgLabel, roleLabel, hint, defaultOrg, defaultRole,
}: {
  orgs: PickOrg[]; orgLabel: string; roleLabel: string; hint?: string; defaultOrg?: number; defaultRole?: string;
}) {
  const [orgId, setOrgId] = useState<number | "">(defaultOrg ?? "");
  const roles = orgs.find((o) => o.id === orgId)?.roles ?? [];
  const groups = [...new Set(orgs.map((o) => o.group))];
  return (
    <>
      <label className="field">
        <span>{orgLabel}</span>
        <select name="orgId" required value={orgId} onChange={(e) => setOrgId(e.target.value ? Number(e.target.value) : "")}>
          <option value="" disabled>—</option>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {orgs.filter((o) => o.group === g).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <label className="field">
        <span>{roleLabel}</span>
        <select name="role" required defaultValue={defaultRole ?? ""} key={orgId} disabled={!roles.length}>
          <option value="" disabled>{roles.length ? "—" : hint}</option>
          {roles.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      </label>
    </>
  );
}
