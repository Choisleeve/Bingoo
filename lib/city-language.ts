const terms=[
  {key:"draft",pattern:/初稿|草稿|\bdraft\b/iu},
  {key:"reviewFirst",pattern:/望望先|先睇|初步審閱|初步审阅|first look|preliminary review/iu},
  {key:"clientPending",pattern:/未\s*(?:final\s*confirm|最终确认|最終確認)|client.{0,20}(?:not yet|hasn.t)\s+(?:final|confirmed|approved)/iu},
  {key:"holdPublication",pattern:/唔好住出街|唔好.{0,4}發布|暂不.{0,4}发布|暫不.{0,4}發布|do not publish|don.t publish|hold publication/iu},
  {key:"timeUnconfirmed",pattern:/聽朝|听朝|明天上午|聽日朝早|tomorrow morning|明早/iu},
] as const;

export function reportSignals(report:string) {
  return terms.flatMap(({key,pattern})=>{
    const evidence=report.match(pattern)?.[0];
    return evidence?[{key,evidence}]:[];
  });
}

export const experienceGroups=["workingPattern","holidays","travel","handover","language","decision","personalTime","capacity","external","preparation"] as const;
export function experienceGroup(text:string) {
  const rules=[
    /调休|調休|工作制度|工作时段|工作時段|working pattern/iu,
    /假期|节假|節假|holiday/iu,
    /跨城|通勤|口岸|commut/iu,
    /交付|验收|驗收|handover|acceptance/iu,
    /粤语|粵語|繁体|繁體|语言|語言|Cantonese/iu,
    /审批|審批|批准|approval/iu,
    /私人|下班|quiet hours|personal time/iu,
    /工时|工時|关键人员|關鍵成員|capacity/iu,
    /供应商|供應商|协作链接|協作連結|vendor/iu,
    /前置条件|前置條件|准备|準備|prerequisite/iu,
  ];
  const index=rules.findIndex(rule=>rule.test(text));
  return experienceGroups[index];
}
