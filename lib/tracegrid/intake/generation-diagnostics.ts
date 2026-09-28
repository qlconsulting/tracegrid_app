import type { ZodError } from 'zod';
const fields=new Set('summary descriptors who what when where why objective objectiveQuote answer chatUpdates suggestions clearFields field value quote origin name description startDate endDate focus keywords sourceScope mode sources explicit timeZone features expectedDeliverable format specifics searchTargets priority confidence outputLanguage ingestion findings domain domainQuote ready count missing clarifications'.split(' '));
/** Diagnostic categories only: never model values or arbitrary property names. */
export function generationSchemaDiagnostic(error:ZodError){return error.issues.slice(0,8).map(issue=>{
 const path=issue.path.map(p=>typeof p==='number'?'item':fields.has(String(p))?p:'field').join('.')||'root';
 const extras=issue.code==='unrecognized_keys'?':'+issue.keys.map(k=>fields.has(k)?k:'other').slice(0,6).join('/'):'';
 return `${path}:${issue.code}${extras}`;
}).join(', ');}
