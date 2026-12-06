import cn from "@/locales/zh-CN.json";
import hk from "@/locales/zh-HK.json";
import en from "@/locales/en.json";
export const locales=["zh-CN","zh-HK","en"] as const;
export type Locale=typeof locales[number];
const messages={"zh-CN":cn,"zh-HK":hk,en};
export const isLocale=(value:unknown):value is Locale=>locales.some(item=>item===value);
export const translate=(locale:Locale)=>(key:string)=> (messages[locale] as Record<string,string>)[key]??cn.unknown;
export type T=ReturnType<typeof translate>;
export const languageNames={"zh-CN":"简体中文","zh-HK":"繁體中文","en":"English"};
export function formatDate(value: string|number|Date,locale:Locale,options:Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(locale,{...options,timeZone:"Asia/Hong_Kong"}).format(new Date(value));
}
