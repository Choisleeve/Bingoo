import { formatDate } from "@/lib/i18n";
import type { Actions } from "./client";

type ChangeRow={label:string;before?:string|null;after?:string|null};
export function ScheduleChanges({rows,actions}:{rows:ChangeRow[];actions:Actions}) {
  const {locale,t}=actions;
  const format=(value?:string|null)=>value?formatDate(value,locale,{year:"numeric",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}):t("unknown");
  const duration=(amount:number,unit:"hour"|"minute"|"second")=>new Intl.NumberFormat(locale,{style:"unit",unit,unitDisplay:"short"}).format(amount);
  const labels=[t("scheduleChangeField"),t("original"),t("sandboxAdjusted"),t("scheduleChangeDelta")];
  return <section className="schedule-changes">
    <h4>{t("scheduleChanges")}</h4>
    <table role="table" aria-label={t("scheduleChanges")}>
      <thead><tr>{labels.map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>{rows.map(({label,before,after},index)=>{
        const delta=before&&after?Date.parse(after)-Date.parse(before):NaN;
        const changed=Number.isFinite(delta)?delta!==0:Boolean(before)!==Boolean(after);
        const same=t("sandboxUnchanged");
        let offset=changed?t(after?"scheduleDateAdded":"scheduleDateRemoved"):same;
        if(changed&&Number.isFinite(delta)){
          const seconds=Math.round(Math.abs(delta)/1000);
          const [hours,minutes,rest]=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60];
          const amount=[hours?duration(hours,"hour"):"",minutes?duration(minutes,"minute"):"",rest||!hours&&!minutes?duration(rest,"second"):""].filter(Boolean).join(" ");
          offset=t(delta<0?"sandboxEarlier":"sandboxLater").replace("{amount}",amount);
        }
        return <tr key={label+index} data-changed={changed}>
          <th scope="row">{label}</th>
          <td className="schedule-before"><small>{labels[1]}</small>{format(before)}</td>
          <td className="schedule-after"><small>{labels[2]}</small>{format(after)}</td>
          <td className="schedule-delta"><span>{offset}</span></td>
        </tr>;
      })}</tbody>
    </table>
  </section>;
}
