import type { PickOrg } from "@/components/OrgRolePicker";
import { listOrgs } from "./data";
import { tk, type Lang } from "./i18n";
import { rolesForOrgKind } from "./rules";

/**
 * Организации для выбора при регистрации: каждая компания группы со своими субподрядчиками
 * и партнёрами, с ролями, допустимыми для организации. Роль администратора не предлагается.
 */
export async function signupOrgs(lang: Lang, onlyCompany?: number, withAdmin = false): Promise<PickOrg[]> {
  const orgs = await listOrgs();
  const out: PickOrg[] = [];
  for (const c of orgs.filter((o) => o.kind === "GROUP_COMPANY" && (!onlyCompany || o.id === onlyCompany))) {
    for (const o of [c, ...orgs.filter((x) => x.parentId === c.id)]) {
      out.push({
        id: o.id,
        name: o.id === c.id ? o.name : `${o.name} · ${tk(lang, "kind", o.kind).toLowerCase()}`,
        group: c.name,
        roles: rolesForOrgKind(o.kind).filter((r) => withAdmin || r !== "ADMIN").map((r) => ({ value: r, label: tk(lang, "role", r) })),
      });
    }
  }
  return out;
}
