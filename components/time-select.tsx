"use client";

import type {T} from "@/lib/i18n";

const clockOptions=(count:number)=>Array.from({length:count},(_,value)=>String(value).padStart(2,"0"));
const hours=clockOptions(24),minutes=clockOptions(60);

export function TimeSelect({label,value,onChange,t,allowEmpty=false}:{
  label:string;value:string;onChange:(time:string)=>void;t:T;allowEmpty?:boolean;
}) {
  const [hour,minute]=value.split(":");
  return <fieldset className="choice-field">
    <legend>{label}</legend>
    <div className="clock-select">
      <select aria-label={label+" · "+t("clockHour")} value={hour} required={!allowEmpty}
        onChange={event=>onChange(event.target.value?event.target.value+":"+(minute||"00"):"")}>
        <option value="" disabled={!allowEmpty}>{allowEmpty?t("none"):t("clockHour")}</option>
        {hours.map(option=><option key={option}>{option}</option>)}
      </select>
      <span aria-hidden="true">:</span>
      <select aria-label={label+" · "+t("clockMinute")} value={minute??""} disabled={!hour}
        onChange={event=>onChange(hour+":"+event.target.value)}>
        <option value="" disabled>{t("clockMinute")}</option>
        {minutes.map(option=><option key={option}>{option}</option>)}
      </select>
    </div>
  </fieldset>;
}
