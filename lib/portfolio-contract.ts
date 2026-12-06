import {z} from "zod";

const id=z.uuid();
const timestamp=z.iso.datetime({offset:true});
export const portfolioMove=z.object({id,project:id,version:z.number().int().positive(),from:timestamp,to:timestamp}).strict();
export const portfolioImpact=z.object({project:id,before:z.number().int().nonnegative(),after:z.number().int().nonnegative()});
export const portfolioPlan=z.object({
  planKind:z.literal("portfolioBatch"),target:id,status:z.enum(["awaiting","ready","applied","rejected","reverted"]),
  moves:z.array(portfolioMove).min(1).max(8),impact:z.array(portfolioImpact).min(2).max(30),
  requiredUsers:z.array(id),approvals:z.array(z.object({user:id,at:z.string()})),
  preview:z.string().length(64).optional(),
  appliedVersions:z.record(id,z.number().int()).optional(),
}).strict();
export type PortfolioMove=z.infer<typeof portfolioMove>;
export type PortfolioPlan=z.infer<typeof portfolioPlan>;
export type PortfolioCandidate={preview:string;moves:PortfolioMove[];impact:z.infer<typeof portfolioImpact>[]};
export type PortfolioResult={options:PortfolioCandidate[];blocked:string[];projectCount:number;limited:boolean};
