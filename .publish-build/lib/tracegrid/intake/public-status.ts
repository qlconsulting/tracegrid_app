import { INTAKE_RECOVERY_NOTICE, INTAKE_RELEASED_NOTICE } from './generation-lifecycle';
import { ApiResponseError, SESSION_REQUIRED_MESSAGE } from '../api-response';
/** TraceGrid's own intake wording, such as a readiness question or a request check, shown exactly as written. Upstream
 * provider errors and response bodies never use this class, so they still pass through the mapping below. */
export class IntakeNotice extends Error{constructor(message:string){super(message);this.name='IntakeNotice';}}
/** Never display upstream provider errors or response bodies in intake. */
export function publicIntakeError(error:unknown,fallback='TraceGrid could not complete source preparation. Your input is retained. Check the saved result before retrying.'):string{
 if(error instanceof ApiResponseError&&error.status===401)return SESSION_REQUIRED_MESSAGE;
 if(error instanceof IntakeNotice&&error.message.trim())return error.message;
 const text=error instanceof Error?error.message:typeof error==='string'?error:'';
 if(text===SESSION_REQUIRED_MESSAGE)return text;
 if(text.startsWith('TraceGrid intelligence is unavailable right now. Your input is retained')||text.startsWith('TraceGrid intelligence rejected its credential. Your input is retained')||text.startsWith('TraceGrid could not complete source preparation.'))return text;
 if(text===INTAKE_RECOVERY_NOTICE)return INTAKE_RECOVERY_NOTICE;
 if(text===INTAKE_RELEASED_NOTICE)return 'The earlier review did not finish in time and was released. Your input is retained. Retry to start a new review.';
 if(/intelligence rejected its credential|model authorization failed \(HTTP (?:401|403)\)|Unable to load Teable AI models \((?:401|403)\)/.test(text))return 'TraceGrid intelligence rejected its credential. Your input is retained and no generation was started. An administrator must restore the intelligence credential before a model review can run.';
 if(/intelligence is starting up|intelligence models are currently unavailable|No TraceGrid intelligence model|intelligence is not configured/.test(text))return 'TraceGrid intelligence is unavailable right now. Your input is retained and no generation was started. Retry in a moment.';
 if(/Review related failures and save a substantive revision|This method has a documented failure/.test(text))return 'Intake preparation is blocked by an earlier recorded failure. Your input is retained. An administrator must review this preparation; repeated submissions will not resolve it.';
 if(text==='No saved review was found for this request. Your text is retained; retry the request to submit it.')return text;
 if(/did not confirm (?:this saved request|the requested operation)/.test(text))return 'The response could not be confirmed. Your request is retained; check the original saved review before retrying.';
 if(/invalid response schema|did not return one bounded response/.test(text))return 'The Conductor returned an incomplete or invalid review. Your input and edits are retained. Retry this request when ready; no mission was started.';
 if(/timed out|timeout|deadline elapsed/i.test(text)||error instanceof Error&&error.name==='TimeoutError')return 'The review did not finish within its time limit. Your input is retained. Check the saved result before retrying.';
 if(/This agent has an unfinished generation/.test(text))return 'Another review for this intake is still finishing. Your source and edits are retained. Retry in a moment.';
 if(text==='Your inputs changed before review began. Send the current request when you are ready.'||text==='Your inputs changed during review. Your edits were kept; send the updated request to confirm it.')return text;
 if(text==='The generated mission prompt must fit the 6,000-character description. Your current intake is retained.'||text.startsWith('Prompt not generated. Confirm a clear objective and at least 3 of Who, What, When, Where and Why'))return text;
 if(/URL returns more than 10 MB|source exceeds 10 MB/i.test(text))return 'This page or document is larger than the 10 MB reading limit. Paste the relevant section in Direct Entry or upload a smaller copy.';
 if(/10 MB/i.test(text))return 'This file exceeds the 10 MB upload limit. Upload a smaller file or paste the relevant source text.';
 if(/60,000 characters/i.test(text))return 'This saved retrieval used the previous source-size limit. Retry source retrieval to process it with the updated reader.';
 if(/too large|extraction limit|bounded extraction|500 pages/i.test(text))return 'This input exceeds the processing budget. Upload a smaller document or paste a focused section; your current input is retained.';
 if(/OCR|too little readable text|image-only/i.test(text))return 'No readable text was found. Upload a searchable document or paste a transcript of the image, scan, audio or video.';
 if(/encryption|could not be read/i.test(text))return 'The document could not be read. Upload an unencrypted copy with selectable text, or paste its contents.';
 if(/public HTTPS|private|destination|URL.*token/i.test(text))return 'Use a public HTTPS link that does not require account access.';
 if(/unsupported.*(?:document|file|webpage)|supported webpage/i.test(text))return 'Choose a public webpage, PDF, DOCX, PPTX, TXT, MD, or CSV with readable text.';
 if(/429|too many requests/i.test(text))return 'Source preparation is busy. Wait briefly, then check the saved result.';
 return fallback;
}
export function publicRetrievalNotice(status:{status?:string;native?:{status?:string};direct?:{status?:string;detail?:string};attempts?:{detail?:string}[];blockers?:string[]}):string{
 if(status.native?.status==='pending')return 'The source is processing. Checking this saved retrieval will not start another scrape.';
 if(status.status==='indeterminate')return 'The last retrieval outcome is unconfirmed. Check the saved retrieval before starting another attempt.';
 if(status.status==='retrieved')return 'Readable source text is available. Retrieval does not establish factual accuracy.';
 if(status.status==='checking')return 'TraceGrid is reading the selected source and checking available extraction capabilities.';
 const detail=[status.direct?.detail,...(status.attempts??[]).map(a=>a.detail),...(status.blockers??[])].join(' ');
 if(/source extraction service restricted access/i.test(detail))return 'The source extraction service restricted this website, and the public-page reader could not retrieve it. Paste readable text, upload a copy, or keep the link for later and continue with your mission request.';
 if(/requested source page was not found|HTTP 404/i.test(detail))return 'This source page was not found. Check the exact URL, paste its text, or keep the link for later and continue with your mission request.';
 if(/Direct GET timed out|Direct GET could not read|website closed the connection/i.test(detail))return 'The public-page reader could not finish retrieving this website. Your link is retained. Retry this confirmed failed read, paste readable text, or continue with your request.';
 const restricted=/access denied|HTTP (?:401|403|451)|CAPTCHA|interstitial/i.test(detail);
 if(/Review related failures and save a substantive revision|This method has a documented failure/i.test(detail))return `${restricted?'The website restricted direct access. ':''}Automated recovery also stopped for review of an earlier reader failure. Your link is retained. Paste the article text in Direct Entry or upload a readable copy while an administrator reviews recovery.`;
 if(restricted)return 'The website restricted automated access or returned an access-check page. Paste the article text in Direct Entry or upload a readable copy.';
 if(status.native?.status==='error')return 'The source extraction service could not return readable text. Paste the source, upload a readable copy, or keep the link for later and continue with your mission request.';
 if(status.direct?.status==='rejected')return publicIntakeError(detail,'Check that this link opens a supported public page or document.');
 return 'The built-in source reader could not complete this page. Your input is retained. Paste readable source text or upload a document.';
}
