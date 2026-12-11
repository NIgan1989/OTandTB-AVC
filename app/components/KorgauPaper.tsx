import { KG_CATEGORIES, KG_TYPES, type Korgau, type YesNo } from "@/lib/korgau";
import { fmtDate } from "@/lib/i18n";

/**
 * Лист карты «Қорғау» по бланку компании: слева сведения о наблюдении, справа меры и отметки.
 * Текст бланка всегда на русском, как в утверждённой форме. Пустая карта печатается как бланк.
 */
export function KorgauPaper({ k, fio, org }: { k: Partial<Korgau>; fio: string; org: string }) {
  const box = (on: boolean) => <span className={`kg-box ${on ? "on" : ""}`}>{on ? "✓" : ""}</span>;
  const types = k.types ?? [];
  const cats = k.categories ?? [];
  const yn = (v: YesNo | undefined) => (
    <>
      <td className="kg-yn">{box(v === "Y")} ДА</td>
      <td className="kg-yn">{box(v === "N")} НЕТ</td>
    </>
  );
  const [date, time] = (k.observedAt ?? "").split(" ");
  const rows: [string, string][] = [];
  for (let i = 0; i < KG_CATEGORIES.length; i += 2) rows.push([KG_CATEGORIES[i], KG_CATEGORIES[i + 1]]);
  return (
    <div className="paper kg">
      <div className="kg-cols">
        <div className="kg-col">
          <div className="kg-h">КАРТА «ҚОРҒАУ»</div>
          <div className="kg-types">
            {KG_TYPES.map((name, i) => (
              <div key={i} className={i === 3 ? "wide" : ""}>{box(types.includes(i))}<span>{name}</span></div>
            ))}
          </div>
          <div className="kg-h">Ваши ФИО</div>
          <div className="kg-v">{fio}</div>
          <div className="kg-h">Ваша организация / структурное подразделение</div>
          <div className="kg-v">{org}</div>
          <div className="kg-h">Дата и время</div>
          <div className="kg-v">{date ? `${fmtDate(date)} ${time && time !== "00:00" ? time : ""}` : ""}</div>
          <div className="kg-h">Объект / Участок</div>
          <div className="kg-v">{k.place}</div>
          <div className="kg-h">Наблюдаемая компания / участок / объект</div>
          <div className="kg-v">{k.observedOrg}</div>
          <div className="kg-h">КАТЕГОРИЯ НАБЛЮДЕНИЯ</div>
          <table className="kg-cat">
            <tbody>
              {rows.map(([a, b], r) => (
                <tr key={r}>
                  <td className="kg-mark">{cats.includes(r * 2) ? "✓" : ""}</td>
                  <td>{a}</td>
                  <td className="kg-mark">{cats.includes(r * 2 + 1) ? "✓" : ""}</td>
                  <td>{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="kg-h">ОПИШИТЕ ВАШЕ НАБЛЮДЕНИЕ / ПРЕДЛОЖЕНИЕ</div>
          <div className="kg-v tall">{k.description}</div>
          <div className="kg-h">№ карты в ЭБД <small>(только для регистраторов карты «Қорғау» в ЭБД)</small></div>
          <div className="kg-v">{k.ebdNumber}</div>
        </div>
        <div className="kg-col">
          <div className="kg-h">КАКОВЫ ВОЗМОЖНЫЕ ПОСЛЕДСТВИЯ НАБЛЮДЕНИЯ ИЛИ ПРЕИМУЩЕСТВА ХОРОШЕЙ ПРАКТИКИ / ВАШЕГО ПРЕДЛОЖЕНИЯ?</div>
          <div className="kg-v mid">{k.consequences}</div>
          <div className="kg-h">КАКИЕ МЕРЫ ВЫ ПРЕДПРИНЯЛИ?</div>
          <div className="kg-v mid">{k.measures}</div>
          <div className="kg-h">КАКИЕ ДЕЙСТВИЯ ВЫ ПРЕДПРИНЯЛИ ДЛЯ ПООЩРЕНИЯ ХОРОШЕЙ ПРАКТИКИ?</div>
          <div className="kg-v mid">{k.encourage}</div>
          <table className="kg-q">
            <tbody>
              <tr><td>ОБСУДИЛИ ЛИ ВЫ НЕБЕЗОПАСНОЕ ДЕЙСТВИЕ / НЕБЕЗОПАСНОЕ ПОВЕДЕНИЕ С НАБЛЮДАЕМЫМ?</td>{yn(k.discussed)}</tr>
              <tr><td>СООБЩИЛИ ЛИ ОТВЕТСТВЕННОМУ ЛИЦУ?</td>{yn(k.reported)}</tr>
            </tbody>
          </table>
          <div className="kg-h">КОМУ ВЫ СООБЩИЛИ О НАБЛЮДЕНИИ? <small>(обязательно для небезопасного действия / поведения / опасного фактора / опасного случая)</small></div>
          <div className="kg-v">{k.reportedTo}</div>
          <table className="kg-q">
            <tbody>
              <tr><td>БЫЛО ЛИ НЕБЕЗОПАСНОЕ УСЛОВИЕ / ПОВЕДЕНИЕ ИСПРАВЛЕНО И ОПАСНОСТЬ УСТРАНЕНА?</td>{yn(k.fixed)}</tr>
            </tbody>
          </table>
          <p className="kg-note">Спасибо! А сейчас передайте карту «Қорғау» ответственному лицу, либо опустите в ящик для сбора карт или зарегистрируйте в ЭБД</p>
          <div className="kg-h">КОРРЕКТИРУЮЩИЕ И ПРЕДУПРЕЖДАЮЩИЕ ДЕЙСТВИЯ / ИЗВЛЕЧЁННЫЕ УРОКИ <small>(заполняется ответственным лицом отдела ПБ, ОТиООС до регистрации)</small></div>
          <div className="kg-v tall">{k.corrective}</div>
          <div className="kg-line"><b>ФИО:</b> <span>{k.respName}</span></div>
          <div className="kg-line"><b>Дата:</b> <span>{k.respDate ? fmtDate(k.respDate) : ""}</span></div>
          <table className="kg-q">
            <tbody>
              <tr><td>АДМИНИСТРАТОР КАРТЫ «ҚОРҒАУ» ДОЛЖЕН ОПРЕДЕЛИТЬ, ОТНОСИТСЯ ЛИ ДАННОЕ НАБЛЮДЕНИЕ К ПОТЕНЦИАЛЬНО ОПАСНОЙ СИТУАЦИИ</td>{yn(k.potential)}</tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
