Quick Teable Implementation Prompt
text
TRACEGRID MISSION LIFECYCLE RESET AND PERSISTENCE
Implement mission lifecycle persistence and clean-session reset behavior.
1. Mission completion persistence
When a mission concludes—whether it is:
- Complete- Conditional- Escalated- Failed- Blocked- Cancelled
save all mission data to Teable before resetting the active mission state.
Persist, as applicable:
- mission inputs- refined mission description- selected Source Scope- time window and time zone- selected language and translation settings- assigned agents- agent specifications- tools and conduits used- RAG references- task statuses- agent outputs- evidence- source records- entities and relationships- validation results- confidence assessments- reports- recommendations- success and failure records- errors and limitations- audit history- final mission status- completion timestamp
Do not mark the mission closed until persistence succeeds or the system clearly records that persistence is pending or failed.
2. New mission reset
When the user starts a new mission:
- create a new mission identifier- clear the active mission workspace- reset the Mission Description- reset Source Scope selections- reset date and time fields- reset language settings- reset confidence threshold- reset Requested Intelligence Outputs- clear Supporting Material- clear active agent assignments- clear active task statuses- clear temporary RAG- clear interim evidence- clear temporary entities and relationships- clear active validation results- clear interim reports- clear live-feed events from the active workspace- reset progress indicators- reset confidence indicators- reset error and alert states
Do not delete historical mission data.
Historical missions, reports, evidence, entities, relationships, and audit records must remain accessible through their respective application areas.
3. Separation of active and historical state
Clearly separate:
- Active Mission State- Persisted Mission History- Shared or reusable intelligence- Temporary execution data
Only data explicitly designated as reusable or shared may carry forward into a new mission.
Do not allow prior mission data to contaminate a new mission unintentionally.
4. Reset timing
The reset must occur only after:
1. The prior mission status is recorded.2. Mission data is persisted or persistence failure is clearly reported.3. Required audit records are written.4. The application confirms that the active mission has ended.
The new mission interface must open in a clean, ready state.
5. Failure handling
If persistence fails:
- do not silently discard mission data- preserve recoverable local state- display a clear persistence warning- identify whether retry is available- prevent irreversible reset until the data is safely stored or explicitly acknowledged by an authorized user- record the failure in the audit history
6. Security and deployment
Apply Cloudfilt.com to the relevant TraceGrid application surfaces.
Respect the configured Teable deployment mode:
- TEABLE_LOCAL_SELF_HOSTED- TEABLE_PRIVATE_NETWORK- TEABLE_CLOUD- TEABLE_DISABLED_OR_UNAVAILABLE
If Teable is unavailable, use the approved degraded persistence mode and queue data for reconciliation when possible.
The governing principle is:
Persist the completed mission before resetting the active workspace. Start every new mission with a clean state while preserving all historical mission data.
Also, in the Mission intake UI include an optional keyword search given users have keywords they want to search for.