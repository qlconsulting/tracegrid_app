// Archive styling scoped to the dashboard; no global styles are installed.
export const dashboardStyles = [
  // :root
  "[--canvas:#07070b] [--panel:#0e0e14] [--line:#252530] [--muted:#777789] [--text:#f2f2f7] [--purple:#8b5cf6] [--purple-deep:#4f2aa8] [--green:#47f28f] [--red:#ff466d]",
  // button
  "[&_button]:[font:inherit] [&_button]:[color:inherit]",
  // input
  "[&_input]:[font:inherit]",
  // .app-shell
  "[min-height:100vh] [color:var(--text)] [background:radial-gradient(circle_at_38%_-10%,rgba(94,45,180,.15),transparent_30%),var(--canvas)] [display:flex] [flex-direction:column]",
  // .app-header
  "[&_.app-header]:[height:64px] [&_.app-header]:[padding:0_22px] [&_.app-header]:[position:sticky] [&_.app-header]:[top:0] [&_.app-header]:[z-index:20] [&_.app-header]:[display:flex] [&_.app-header]:[align-items:center] [&_.app-header]:[justify-content:space-between] [&_.app-header]:[border-bottom:1px_solid_var(--line)] [&_.app-header]:[background:rgba(7,7,11,.92)] [&_.app-header]:[backdrop-filter:blur(18px)]",
  // .brand
  "[&_.brand]:[display:flex] [&_.brand]:[align-items:center] [&_.brand]:[gap:11px]",
  // .system-state
  "[&_.system-state]:[display:flex] [&_.system-state]:[align-items:center] [&_.system-state]:[gap:20px] [&_.system-state]:[color:#727282] [&_.system-state]:[font:9px_'JetBrains_Mono',monospace]",
  // .brand-mark
  "[&_.brand-mark]:[display:flex] [&_.brand-mark]:[align-items:center] [&_.brand-mark]:[width:34px] [&_.brand-mark]:[height:34px] [&_.brand-mark]:[justify-content:center] [&_.brand-mark]:[color:#fff] [&_.brand-mark]:[background:linear-gradient(145deg,#7c3aed,#382070)] [&_.brand-mark]:[border:1px_solid_#9f7aea] [&_.brand-mark]:[border-radius:9px] [&_.brand-mark]:[box-shadow:0_0_22px_rgba(139,92,246,.3)]",
  // .mission-actions
  "[&_.mission-actions]:[display:flex] [&_.mission-actions]:[align-items:center] [&_.mission-actions]:[gap:8px]",
  // .button
  "[&_.button]:[display:flex] [&_.button]:[align-items:center] [&_.button]:[height:34px] [&_.button]:[padding:0_12px] [&_.button]:[gap:7px] [&_.button]:[border:1px_solid_#30303a] [&_.button]:[border-radius:6px] [&_.button]:[background:#17171f] [&_.button]:[font-size:10px] [&_.button]:[font-weight:600] [&_.button]:[cursor:pointer] [&_.button]:[transition:.2s_ease]",
  // .diversity-title span
  "[&_.diversity-title_span]:[display:flex] [&_.diversity-title_span]:[align-items:center] [&_.diversity-title_span]:[gap:6px] [&_.diversity-title_span]:[color:#aaaaba]",
  // .feed-id stays a table cell so the fixed column widths hold; its inner .feed-cell carries the flex layout.
  "[&_.feed-id]:[font:9px_'JetBrains_Mono',monospace] [&_.feed-cell]:[display:flex] [&_.feed-cell]:[align-items:center] [&_.feed-cell]:[gap:6px] [&_.feed-cell]:[min-width:0]",
  // .status
  "[&_.status]:[display:flex] [&_.status]:[align-items:center] [&_.status]:[gap:4px] [&_.status]:[font-size:8px]",
  // .report-link
  "[&_.report-link]:[display:flex] [&_.report-link]:[align-items:center] [&_.report-link]:[justify-content:flex-end] [&_.report-link]:[gap:4px] [&_.report-link]:[padding:0] [&_.report-link]:[border:0] [&_.report-link]:[color:#9b79e5] [&_.report-link]:[background:transparent] [&_.report-link]:[font-size:8px] [&_.report-link]:[cursor:pointer]",
  // .brand b
  "[&_.brand_b]:[font-size:15px] [&_.brand_b]:[letter-spacing:.08em]",
  // .brand b span
  "[&_.brand_b_span]:[color:var(--purple)]",
  // .brand small
  "[&_.brand_small]:[display:block] [&_.brand_small]:[margin-top:2px] [&_.brand_small]:[color:#626272] [&_.brand_small]:[font:8px_'JetBrains_Mono',monospace] [&_.brand_small]:[letter-spacing:.2em]",
  // .system-state > span
  "[&_.system-state_>_span]:[display:flex] [&_.system-state_>_span]:[align-items:center] [&_.system-state_>_span]:[gap:6px]",
  // .system-state > span:first-child
  "[&_.system-state_>_span:first-child]:[color:var(--green)]",
  // .notification
  "[&_.notification]:[position:relative] [&_.notification]:[border:0] [&_.notification]:[background:transparent] [&_.notification]:[color:#8d8d9b] [&_.notification]:[cursor:pointer]",
  // .icon-button
  "[&_.icon-button]:[position:relative] [&_.icon-button]:[border:0] [&_.icon-button]:[background:transparent] [&_.icon-button]:[color:#8d8d9b] [&_.icon-button]:[cursor:pointer]",
  // .notification i
  "[&_.notification_i]:[position:absolute] [&_.notification_i]:[top:-2px] [&_.notification_i]:[right:-1px] [&_.notification_i]:[width:5px] [&_.notification_i]:[height:5px] [&_.notification_i]:[border-radius:50%] [&_.notification_i]:[background:var(--red)]",
  // .operator
  "[&_.operator]:[width:30px] [&_.operator]:[height:30px] [&_.operator]:[display:grid] [&_.operator]:[place-items:center] [&_.operator]:[border:1px_solid_#4a356f] [&_.operator]:[border-radius:50%] [&_.operator]:[color:#cbb5fa] [&_.operator]:[background:#211632] [&_.operator]:[font:10px_'JetBrains_Mono',monospace]",
  // .dashboard
  "[&_.dashboard]:[max-width:none] [&_.dashboard]:[margin:0] [&_.dashboard]:[padding:10px_0_0] [&_.dashboard]:[display:grid] [&_.dashboard]:[grid-template-columns:minmax(260px,.85fr)_minmax(400px,1.6fr)_minmax(300px,1fr)] [&_.dashboard]:[grid-template-areas:'profile_profile_performance'_'left_map_feed'] [&_.dashboard]:[gap:12px] [&_.dashboard]:[align-items:stretch] [&_.dashboard]:[width:100%] [&_.dashboard]:[flex:1_1_auto] [&_.dashboard]:[min-height:calc(100vh_-_64px)] [&_.dashboard]:[grid-template-rows:auto_minmax(632px,_1fr)_auto]",
  // .panel
  "[&_.dashboard_>_*]:min-w-0 [&_.mission-top_>_*]:min-w-0 [&_.mission-identity]:break-words [&_.agent-row]:cursor-pointer [&_.feed-id]:min-w-0 [&_.feed-id_b]:break-words [&_.metric]:min-w-0 [&_.mission-meta_b]:break-words",
  "[&_.panel]:[overflow:hidden] [&_.panel]:[border:1px_solid_var(--line)] [&_.panel]:[border-radius:10px] [&_.panel]:[background:linear-gradient(150deg,rgba(18,18,26,.97),rgba(11,11,16,.98))] [&_.panel]:[box-shadow:0_12px_35px_rgba(0,0,0,.18)]",
  // .panel-header
  "[&_.panel-header]:[min-height:58px] [&_.panel-header]:[padding:13px_16px] [&_.panel-header]:[display:flex] [&_.panel-header]:[align-items:center] [&_.panel-header]:[justify-content:space-between] [&_.panel-header]:[border-bottom:1px_solid_var(--line)]",
  // .panel-header h2
  "[&_.panel-header_h2]:[margin-top:4px] [&_.panel-header_h2]:[font-size:13px] [&_.panel-header_h2]:[font-weight:600]",
  // .eyebrow
  "[&_.eyebrow]:[color:#686878] [&_.eyebrow]:[font:8px_'JetBrains_Mono',monospace] [&_.eyebrow]:[letter-spacing:.17em]",
  // .mission-profile
  "[&_.mission-profile]:[grid-area:profile] [&_.mission-profile]:[padding:18px]",
  // .mission-top
  "[&_.mission-top]:[display:flex] [&_.mission-top]:[justify-content:space-between] [&_.mission-top]:[gap:20px]",
  // .mission-kicker
  "[&_.mission-kicker]:[color:var(--green)] [&_.mission-kicker]:[font:9px_'JetBrains_Mono',monospace] [&_.mission-kicker]:[letter-spacing:.12em]",
  // .mission-kicker i
  "[&_.mission-kicker_i]:[width:6px] [&_.mission-kicker_i]:[height:6px] [&_.mission-kicker_i]:[display:inline-block] [&_.mission-kicker_i]:[margin-right:6px] [&_.mission-kicker_i]:[border-radius:50%] [&_.mission-kicker_i]:[background:var(--green)] [&_.mission-kicker_i]:[box-shadow:0_0_10px_var(--green)]",
  // .live-indicator i
  "[&_.live-indicator_i]:[width:6px] [&_.live-indicator_i]:[height:6px] [&_.live-indicator_i]:[display:inline-block] [&_.live-indicator_i]:[margin-right:6px] [&_.live-indicator_i]:[border-radius:50%] [&_.live-indicator_i]:[background:var(--green)] [&_.live-indicator_i]:[box-shadow:0_0_10px_var(--green)]",
  // .pulse-label i
  "[&_.pulse-label_i]:[width:6px] [&_.pulse-label_i]:[height:6px] [&_.pulse-label_i]:[display:inline-block] [&_.pulse-label_i]:[margin-right:6px] [&_.pulse-label_i]:[border-radius:50%] [&_.pulse-label_i]:[background:var(--green)] [&_.pulse-label_i]:[box-shadow:0_0_10px_var(--green)]",
  // .mission-identity h1
  "[&_.mission-identity_h1]:[margin:8px_0_4px] [&_.mission-identity_h1]:[font-size:clamp(22px,2vw,30px)] [&_.mission-identity_h1]:[font-weight:500]",
  // .mission-identity h1 strong
  "[&_.mission-identity_h1_strong]:[color:#b79af8]",
  // .mission-identity p
  "[&_.mission-identity_p]:[color:var(--muted)] [&_.mission-identity_p]:[font-size:11px] [&_.mission-identity_p]:[display:-webkit-box] [&_.mission-identity_p]:[-webkit-line-clamp:3] [&_.mission-identity_p]:[-webkit-box-orient:vertical] [&_.mission-identity_p]:[overflow:hidden]",
  // .button:hover
  "[&_.button:hover]:[transform:translateY(-1px)] [&_.button:hover]:[border-color:#6f4abd]",
  // .button.primary
  "[&_.button.primary]:[border-color:#7043cc] [&_.button.primary]:[background:var(--purple-deep)]",
  // .mission-meta
  "[&_.mission-meta]:[margin:18px_0_14px] [&_.mission-meta]:[padding:11px_0] [&_.mission-meta]:[display:grid] [&_.mission-meta]:[grid-template-columns:1fr_1fr_2fr] [&_.mission-meta]:[border-top:1px_solid_#20202a] [&_.mission-meta]:[border-bottom:1px_solid_#20202a]",
  // .mission-meta > div
  "[&_.mission-meta_>_div]:[padding:0_16px] [&_.mission-meta_>_div]:[border-right:1px_solid_#20202a]",
  // .mission-meta > div:first-child
  "[&_.mission-meta_>_div:first-child]:[padding-left:0]",
  // .mission-meta > div:last-child
  "[&_.mission-meta_>_div:last-child]:[border:0]",
  // .mission-meta span
  "[&_.mission-meta_span]:[display:block] [&_.mission-meta_span]:[margin-bottom:6px] [&_.mission-meta_span]:[color:#686878] [&_.mission-meta_span]:[font-size:9px]",
  // .metric > span
  "[&_.metric_>_span]:[display:block] [&_.metric_>_span]:[margin-bottom:6px] [&_.metric_>_span]:[color:#686878] [&_.metric_>_span]:[font-size:9px]",
  // .mission-meta b
  "[&_.mission-meta_b]:[display:flex] [&_.mission-meta_b]:[align-items:center] [&_.mission-meta_b]:[gap:6px] [&_.mission-meta_b]:[font-size:10px]",
  // .mission-meta .phase
  "[&_.mission-meta_.phase]:[color:#b69cf3]",
  // .metric-grid
  "[&_.metric-grid]:[display:grid] [&_.metric-grid]:[grid-template-columns:repeat(4,1fr)] [&_.metric-grid]:[gap:9px]",
  // .metric
  "[&_.metric]:[padding:11px_12px] [&_.metric]:[border:1px_solid_#24242e] [&_.metric]:[border-radius:7px] [&_.metric]:[background:#101017]",
  // .metric div
  "[&_.metric_div]:[display:flex] [&_.metric_div]:[align-items:baseline]",
  // .metric b
  "[&_.metric_b]:[font:21px_'JetBrains_Mono',monospace]",
  // .metric em
  "[&_.metric_em]:[margin-left:3px] [&_.metric_em]:[color:#aaaaba] [&_.metric_em]:[font-size:10px] [&_.metric_em]:[font-style:normal]",
  // .metric small
  "[&_.metric_small]:[color:var(--green)] [&_.metric_small]:[font:8px_'JetBrains_Mono',monospace]",
  // .performance-panel
  "[&_.performance-panel]:[grid-area:performance] [&_.performance-panel]:[min-height:325px]",
  // .performance-panel > .total-row
  "[&_.performance-panel_>_.total-row]:[margin-right:16px] [&_.performance-panel_>_.total-row]:[margin-left:16px]",
  // .performance-panel > .diversity
  "[&_.performance-panel_>_.diversity]:[margin-right:16px] [&_.performance-panel_>_.diversity]:[margin-left:16px]",
  // .total-row
  "[&_.total-row]:[padding-top:12px] [&_.total-row]:[display:flex] [&_.total-row]:[align-items:flex-end] [&_.total-row]:[justify-content:space-between]",
  // .total-row strong
  "[&_.total-row_strong]:[display:block] [&_.total-row_strong]:[font:30px_'JetBrains_Mono',monospace]",
  // .total-row div span
  "[&_.total-row_div_span]:[color:var(--muted)] [&_.total-row_div_span]:[font-size:9px]",
  // .total-row .up
  "[&_.total-row_.up]:[color:var(--green)] [&_.total-row_.up]:[font:9px_'JetBrains_Mono',monospace]",
  // .diversity
  "[&_.diversity]:[padding:11px] [&_.diversity]:[border:1px_solid_#24242e] [&_.diversity]:[border-radius:7px] [&_.diversity]:[background:#12121a]",
  // .diversity-title
  "[&_.diversity-title]:[display:flex] [&_.diversity-title]:[justify-content:space-between] [&_.diversity-title]:[font-size:10px]",
  // .progress
  "[&_.progress]:[height:4px] [&_.progress]:[margin:10px_0_7px] [&_.progress]:[overflow:hidden] [&_.progress]:[border-radius:5px] [&_.progress]:[background:#292933]",
  // .progress span
  "[&_.progress_span]:[display:block] [&_.progress_span]:[width:82%] [&_.progress_span]:[height:100%] [&_.progress_span]:[background:linear-gradient(90deg,#5b2fb7,#a875ff)] [&_.progress_span]:[box-shadow:0_0_12px_#8b5cf6]",
  // .diversity-legend
  "[&_.diversity-legend]:[display:flex] [&_.diversity-legend]:[justify-content:space-between] [&_.diversity-legend]:[color:#666676] [&_.diversity-legend]:[font:8px_'JetBrains_Mono',monospace]",
  // .feed-footer
  "[&_.feed-footer]:[display:flex] [&_.feed-footer]:[justify-content:space-between] [&_.feed-footer]:[padding:11px_12px] [&_.feed-footer]:[color:#555565] [&_.feed-footer]:[border-top:1px_solid_#22222c] [&_.feed-footer]:[font-size:8px]",
  // .left-stack
  "[&_.left-stack]:[grid-area:left] [&_.left-stack]:[display:grid] [&_.left-stack]:[gap:12px] [&_.left-stack]:[min-height:100%] [&_.left-stack]:[grid-template-rows:minmax(0,_1fr)_auto] [&_.left-stack]:[align-content:stretch]",
  // .table-wrap
  "[&_.table-wrap]:[overflow-x:auto]",
  // table
  "[&_table]:[width:100%] [&_table]:[border-collapse:collapse]",
  // th
  "[&_th]:[padding:9px_12px] [&_th]:[color:#5f5f70] [&_th]:[background:#0c0c12] [&_th]:[font:8px_'JetBrains_Mono',monospace] [&_th]:[text-align:left] [&_th]:[text-transform:uppercase]",
  // th:nth-child(2)
  "[&_th:nth-child(2)]:[text-align:center]",
  // td:nth-child(2)
  "[&_td:nth-child(2)]:[text-align:center]",
  // th:last-child
  "[&_th:last-child]:[text-align:right]",
  // td:last-child
  "[&_td:last-child]:[text-align:right]",
  // td
  "[&_td]:[padding:8px_12px] [&_td]:[border-top:1px_solid_#1e1e27] [&_td]:[color:#adadbb] [&_td]:[font-size:9px]",
  // td:first-child
  "[&_td:first-child]:[display:flex] [&_td:first-child]:[align-items:center] [&_td:first-child]:[gap:7px]",
  // td b
  "[&_td_b]:[color:#efeff4] [&_td_b]:[font-family:'JetBrains_Mono',monospace]",
  // .agent-row
  "[&_.agent-row]:[cursor:pointer] [&_.agent-row]:[transition:background_.2s_ease]",
  // .agent-row:hover
  "[&_.agent-row:hover]:[outline:none] [&_.agent-row:hover]:[background:rgba(139,92,246,.08)]",
  // .agent-row:focus
  "[&_.agent-row:focus]:[outline:none] [&_.agent-row:focus]:[background:rgba(139,92,246,.08)]",
  // .agent-icon
  "[&_.agent-icon]:[width:21px] [&_.agent-icon]:[height:21px] [&_.agent-icon]:[display:grid] [&_.agent-icon]:[place-items:center] [&_.agent-icon]:[border-radius:4px] [&_.agent-icon]:[color:#9d74ec] [&_.agent-icon]:[background:#201631]",
  // .toggle
  "[&_.toggle]:[width:27px] [&_.toggle]:[height:15px] [&_.toggle]:[padding:2px] [&_.toggle]:[border:0] [&_.toggle]:[border-radius:20px] [&_.toggle]:[background:#34343f] [&_.toggle]:[cursor:pointer]",
  // .toggle span
  "[&_.toggle_span]:[width:11px] [&_.toggle_span]:[height:11px] [&_.toggle_span]:[display:block] [&_.toggle_span]:[border-radius:50%] [&_.toggle_span]:[background:#777785] [&_.toggle_span]:[transition:.2s_ease]",
  // .toggle.active
  "[&_.toggle.active]:[background:rgba(71,242,143,.2)]",
  // .toggle.active span
  "[&_.toggle.active_span]:[transform:translateX(12px)] [&_.toggle.active_span]:[background:var(--green)] [&_.toggle.active_span]:[box-shadow:0_0_8px_rgba(71,242,143,.7)]",
  // .header-icon
  "[&_.header-icon]:[color:#7b5bb8]",
  // .filter-list
  "[&_.filter-list]:[padding:5px]",
  // .filter-list button
  "[&_.filter-list_button]:[width:100%] [&_.filter-list_button]:[padding:8px] [&_.filter-list_button]:[display:grid] [&_.filter-list_button]:[grid-template-columns:18px_1fr_12px] [&_.filter-list_button]:[align-items:center] [&_.filter-list_button]:[gap:7px] [&_.filter-list_button]:[border:0] [&_.filter-list_button]:[border-bottom:1px_solid_#1d1d25] [&_.filter-list_button]:[color:#777786] [&_.filter-list_button]:[background:transparent] [&_.filter-list_button]:[font-size:9px] [&_.filter-list_button]:[text-align:left] [&_.filter-list_button]:[cursor:pointer]",
  // .filter-list button:hover
  "[&_.filter-list_button:hover]:[color:#d7d7df] [&_.filter-list_button:hover]:[background:#12121a]",
  // .filter-list button.selected
  "[&_.filter-list_button.selected]:[color:#d7d7df] [&_.filter-list_button.selected]:[background:#12121a]",
  // .filter-check
  "[&_.filter-check]:[width:14px] [&_.filter-check]:[height:14px] [&_.filter-check]:[display:grid] [&_.filter-check]:[place-items:center] [&_.filter-check]:[border:1px_solid_#363640] [&_.filter-check]:[border-radius:3px]",
  // .selected .filter-check
  "[&_.selected_.filter-check]:[color:#fff] [&_.selected_.filter-check]:[border-color:#8b5cf6] [&_.selected_.filter-check]:[background:#6537c4]",
  // .chevron
  "[&_.chevron]:[opacity:.5]",
  // .map-panel
  "[&_.map-panel]:[grid-area:map] [&_.map-panel]:[height:100%] [&_.map-panel]:[display:flex] [&_.map-panel]:[flex-direction:column]",
  // .live-indicator
  "[&_.live-indicator]:[color:var(--green)] [&_.live-indicator]:[font:8px_'JetBrains_Mono',monospace]",
  // .pulse-label
  "[&_.pulse-label]:[color:var(--green)] [&_.pulse-label]:[font:8px_'JetBrains_Mono',monospace]",
  // .signal-alert
  "[&_.signal-alert]:[position:absolute] [&_.signal-alert]:[right:14px] [&_.signal-alert]:[bottom:14px] [&_.signal-alert]:[left:14px] [&_.signal-alert]:[z-index:500] [&_.signal-alert]:[padding:11px] [&_.signal-alert]:[display:flex] [&_.signal-alert]:[align-items:center] [&_.signal-alert]:[gap:10px] [&_.signal-alert]:[border:1px_solid_rgba(255,70,109,.35)] [&_.signal-alert]:[border-radius:7px] [&_.signal-alert]:[background:rgba(27,12,20,.94)] [&_.signal-alert]:[box-shadow:0_10px_30px_rgba(0,0,0,.35)]",
  // .alert-icon
  "[&_.alert-icon]:[width:28px] [&_.alert-icon]:[height:28px] [&_.alert-icon]:[display:grid] [&_.alert-icon]:[place-items:center] [&_.alert-icon]:[color:var(--red)] [&_.alert-icon]:[border-radius:5px] [&_.alert-icon]:[background:rgba(255,70,109,.1)]",
  // .signal-alert div
  "[&_.signal-alert_div]:[flex:1]",
  // .signal-alert small
  "[&_.signal-alert_small]:[display:block] [&_.signal-alert_small]:[color:#917783] [&_.signal-alert_small]:[font-size:8px]",
  // .signal-alert b
  "[&_.signal-alert_b]:[font-size:10px]",
  // .signal-alert button
  "[&_.signal-alert_button]:[padding:6px_9px] [&_.signal-alert_button]:[display:flex] [&_.signal-alert_button]:[align-items:center] [&_.signal-alert_button]:[gap:5px] [&_.signal-alert_button]:[color:#f4abb9] [&_.signal-alert_button]:[border:1px_solid_#5a2838] [&_.signal-alert_button]:[border-radius:4px] [&_.signal-alert_button]:[background:#2e151e] [&_.signal-alert_button]:[font-size:8px] [&_.signal-alert_button]:[cursor:pointer]",
  // .feed-panel
  "[&_.feed-panel]:[grid-area:feed] [&_.feed-panel]:[height:100%] [&_.feed-panel]:[display:flex] [&_.feed-panel]:[flex-direction:column]",
  // .date-filter
  "[&_.date-filter]:[height:38px] [&_.date-filter]:[margin:12px] [&_.date-filter]:[padding:0_9px] [&_.date-filter]:[display:grid] [&_.date-filter]:[grid-template-columns:18px_1fr_auto] [&_.date-filter]:[align-items:center] [&_.date-filter]:[gap:7px] [&_.date-filter]:[border:1px_solid_#292934] [&_.date-filter]:[border-radius:6px] [&_.date-filter]:[color:#797989] [&_.date-filter]:[background:#111118] [&_.date-filter]:[font-size:9px]",
  // .date-filter input
  "[&_.date-filter_input]:[color:#c6c6d0] [&_.date-filter_input]:[border:0] [&_.date-filter_input]:[outline:0] [&_.date-filter_input]:[background:transparent] [&_.date-filter_input]:[color-scheme:dark] [&_.date-filter_input]:[font:9px_'JetBrains_Mono',monospace]",
  // .feed-table keeps column widths fixed while the 50 visible rows rotate.
  "[&_.feed-table]:[table-layout:fixed] [&_.feed-table]:[width:100%] [&_.feed-table]:[border-collapse:collapse]",
  "[&_.feed-col-agent]:[width:24%] [&_.feed-col-source]:[width:26%] [&_.feed-col-time]:[width:16%] [&_.feed-col-result]:[width:16%] [&_.feed-col-action]:[width:18%]",
  // .feed-head
  "[&_.feed-head]:[color:#555565] [&_.feed-head]:[background:#0b0b10] [&_.feed-head]:[font:7px_'JetBrains_Mono',monospace] [&_.feed-head]:[text-transform:uppercase]",
  "[&_.feed-head_th]:[padding:8px_12px] [&_.feed-head_th]:[font-weight:500] [&_.feed-head_th]:[text-align:left]",
  // .feed-item
  "[&_.feed-item_td]:[padding:7px_12px] [&_.feed-item_td]:[border-top:1px_solid_#1e1e27] [&_.feed-item_td]:[vertical-align:middle] [&_.feed-item]:[min-height:49px]",
  // .feed-id i
  "[&_.feed-id_i]:[width:4px] [&_.feed-id_i]:[height:22px] [&_.feed-id_i]:[flex:none] [&_.feed-id_i]:[border-radius:4px] [&_.feed-id_i]:[background:#5c36aa]",
  // Labels wrap at word breaks to two lines at most; a very long word breaks only when it cannot fit, never one character per line.
  "[&_.feed-id_b]:[min-width:0] [&_.feed-id_b]:[display:-webkit-box] [&_.feed-id_b]:[-webkit-line-clamp:2] [&_.feed-id_b]:[-webkit-box-orient:vertical] [&_.feed-id_b]:[overflow:hidden] [&_.feed-id_b]:[overflow-wrap:break-word] [&_.feed-id_b]:[white-space:normal] [&_.feed-id_b]:[line-height:1.35]",
  "[&_.feed-source]:[color:#aaaab7] [&_.feed-source]:[font:9px_'JetBrains_Mono',monospace] [&_.feed-source_span]:[display:-webkit-box] [&_.feed-source_span]:[-webkit-line-clamp:2] [&_.feed-source_span]:[-webkit-box-orient:vertical] [&_.feed-source_span]:[overflow:hidden] [&_.feed-source_span]:[overflow-wrap:break-word] [&_.feed-source_span]:[white-space:normal] [&_.feed-source_span]:[line-height:1.35]",
  "[&_.feed-time]:[white-space:nowrap] [&_.feed-item_.status]:[overflow:hidden] [&_.feed-item_.status]:[text-overflow:ellipsis] [&_.feed-item_.status]:[white-space:nowrap] [&_.report-link]:[overflow:hidden] [&_.report-link]:[white-space:nowrap]",
  "[&_.feed-item_td]:[max-width:0] [&_.feed-item_td]:[overflow:hidden]",
  // .feed-time b
  "[&_.feed-time_b]:[display:block] [&_.feed-time_b]:[color:#aaaab7] [&_.feed-time_b]:[font:8px_'JetBrains_Mono',monospace]",
  // .feed-time span
  "[&_.feed-time_span]:[display:block] [&_.feed-time_span]:[margin-top:3px] [&_.feed-time_span]:[color:#555564] [&_.feed-time_span]:[font-size:7px]",
  // .status.succeeded
  "[&_.status.succeeded]:[color:var(--green)]",
  // .status.failed
  "[&_.status.failed]:[color:var(--red)]",
  // .status.canceled
  "[&_.status.canceled]:[color:#797988]",
  // .report-link:hover
  "[&_.report-link:hover]:[color:#c7b2f5]",
  // .feed-footer button
  "[&_.feed-footer_button]:[padding:0] [&_.feed-footer_button]:[border:0] [&_.feed-footer_button]:[color:#8b67d6] [&_.feed-footer_button]:[background:none] [&_.feed-footer_button]:[cursor:pointer]",
  // .job-detail-backdrop
  "[&_.job-detail-backdrop]:[position:fixed] [&_.job-detail-backdrop]:[inset:0] [&_.job-detail-backdrop]:[z-index:40] [&_.job-detail-backdrop]:[display:flex] [&_.job-detail-backdrop]:[justify-content:flex-end] [&_.job-detail-backdrop]:[background:rgba(3,3,7,.62)] [&_.job-detail-backdrop]:[backdrop-filter:blur(4px)]",
  // .job-detail-panel
  "[&_.job-detail-panel]:[width:min(390px,100%)] [&_.job-detail-panel]:[height:100%] [&_.job-detail-panel]:[padding:22px] [&_.job-detail-panel]:[background:linear-gradient(155deg,#17131f,#0c0c13)] [&_.job-detail-panel]:[border-left:1px_solid_#49356e] [&_.job-detail-panel]:[box-shadow:-18px_0_45px_rgba(0,0,0,.4)]",
  // .job-detail-header
  "[&_.job-detail-header]:[display:flex] [&_.job-detail-header]:[align-items:flex-start] [&_.job-detail-header]:[justify-content:space-between] [&_.job-detail-header]:[padding-bottom:20px] [&_.job-detail-header]:[border-bottom:1px_solid_#292532]",
  // .job-detail-header h2
  "[&_.job-detail-header_h2]:[margin-top:8px] [&_.job-detail-header_h2]:[font-size:18px]",
  // .job-detail-status
  "[&_.job-detail-status]:[margin:18px_0] [&_.job-detail-status]:[padding:10px_12px] [&_.job-detail-status]:[display:flex] [&_.job-detail-status]:[align-items:center] [&_.job-detail-status]:[gap:8px] [&_.job-detail-status]:[border:1px_solid_#2c3b34] [&_.job-detail-status]:[border-radius:6px] [&_.job-detail-status]:[color:#777789] [&_.job-detail-status]:[background:rgba(71,242,143,.05)] [&_.job-detail-status]:[font:9px_'JetBrains_Mono',monospace]",
  // .job-detail-status b
  "[&_.job-detail-status_b]:[color:var(--green)] [&_.job-detail-status_b]:[font-size:8px]",
  // .job-detail-status span:last-child
  "[&_.job-detail-status_span:last-child]:[margin-left:auto] [&_.job-detail-status_span:last-child]:[color:#868694]",
  // .job-status-dot
  "[&_.job-status-dot]:[width:6px] [&_.job-status-dot]:[height:6px] [&_.job-status-dot]:[border-radius:50%] [&_.job-status-dot]:[background:var(--green)] [&_.job-status-dot]:[box-shadow:0_0_9px_var(--green)]",
  // .job-detail-block
  "[&_.job-detail-block]:[padding:14px] [&_.job-detail-block]:[border:1px_solid_#292934] [&_.job-detail-block]:[border-radius:7px] [&_.job-detail-block]:[background:#111119]",
  // .job-detail-grid > div
  "[&_.job-detail-grid_>_div]:[padding:14px] [&_.job-detail-grid_>_div]:[border:1px_solid_#292934] [&_.job-detail-grid_>_div]:[border-radius:7px] [&_.job-detail-grid_>_div]:[background:#111119]",
  // .job-next
  "[&_.job-next]:[padding:14px] [&_.job-next]:[border:1px_solid_#292934] [&_.job-next]:[border-radius:7px] [&_.job-next]:[background:#111119] [&_.job-next]:[margin-top:22px] [&_.job-next]:[display:flex] [&_.job-next]:[align-items:center] [&_.job-next]:[gap:10px]",
  // .job-detail-block span
  "[&_.job-detail-block_span]:[display:block] [&_.job-detail-block_span]:[margin-bottom:7px] [&_.job-detail-block_span]:[color:#696979] [&_.job-detail-block_span]:[font-size:8px]",
  // .job-detail-grid span
  "[&_.job-detail-grid_span]:[display:flex] [&_.job-detail-grid_span]:[margin-bottom:7px] [&_.job-detail-grid_span]:[color:#696979] [&_.job-detail-grid_span]:[font-size:8px] [&_.job-detail-grid_span]:[align-items:center] [&_.job-detail-grid_span]:[gap:5px]",
  // .job-progress span
  "[&_.job-progress_span]:[display:block] [&_.job-progress_span]:[margin-bottom:7px] [&_.job-progress_span]:[color:#696979] [&_.job-progress_span]:[font-size:8px]",
  // .job-next span
  "[&_.job-next_span]:[display:block] [&_.job-next_span]:[margin-bottom:7px] [&_.job-next_span]:[color:#696979] [&_.job-next_span]:[font-size:8px] [&_.job-next_span]:[margin:0]",
  // .job-detail-block strong
  "[&_.job-detail-block_strong]:[font-size:12px] [&_.job-detail-block_strong]:[font-weight:500]",
  // .job-detail-grid
  "[&_.job-detail-grid]:[margin-top:10px] [&_.job-detail-grid]:[display:grid] [&_.job-detail-grid]:[grid-template-columns:1fr_1fr] [&_.job-detail-grid]:[gap:10px]",
  // .job-detail-grid b
  "[&_.job-detail-grid_b]:[display:block] [&_.job-detail-grid_b]:[color:#c9c5d3] [&_.job-detail-grid_b]:[font:9px_'JetBrains_Mono',monospace] [&_.job-detail-grid_b]:[line-height:1.5]",
  // .job-progress
  "[&_.job-progress]:[margin-top:22px]",
  // .job-progress > div:first-child
  "[&_.job-progress_>_div:first-child]:[display:flex] [&_.job-progress_>_div:first-child]:[justify-content:space-between]",
  // .job-progress b
  "[&_.job-progress_b]:[color:#c3a9fb] [&_.job-progress_b]:[font:10px_'JetBrains_Mono',monospace]",
  // .job-progress .progress
  "[&_.job-progress_.progress]:[margin-top:0]",
  // .job-progress .progress span
  "[&_.job-progress_.progress_span]:[height:100%] [&_.job-progress_.progress_span]:[margin:0] [&_.job-progress_.progress_span]:[background:linear-gradient(90deg,#6537c4,#b180ff)] [&_.job-progress_.progress_span]:[box-shadow:0_0_12px_#8b5cf6]",
  // .job-next b
  "[&_.job-next_b]:[flex:1] [&_.job-next_b]:[color:#d6d2df] [&_.job-next_b]:[font-size:10px] [&_.job-next_b]:[font-weight:500]",
  // .job-next svg
  "[&_.job-next_svg]:[color:#8b67d6]",
  // (max-width: 1200px) / .dashboard
  "[@container(max-width:_1200px)]:[&_.dashboard]:[grid-template-columns:minmax(250px,.85fr)_minmax(0,1.4fr)] [@container(max-width:_1200px)]:[&_.dashboard]:[grid-template-areas:'profile_profile'_'performance_performance'_'left_map'_'feed_feed']",
  // (max-width: 1200px) / .performance-panel
  "[@container(max-width:_1200px)]:[&_.performance-panel]:[min-height:auto]",
  // (max-width: 800px) / .app-header
  "[@container(max-width:_800px)]:[&_.app-header]:[padding:0_14px]",
  // (max-width: 800px) / .system-state > span
  "[@container(max-width:_800px)]:[&_.system-state_>_span]:[display:none]",
  // (max-width: 800px) / .dashboard
  "[@container(max-width:_800px)]:[&_.dashboard]:[display:flex] [@container(max-width:_800px)]:[&_.dashboard]:[flex-direction:column] [@container(max-width:_800px)]:[&_.dashboard]:[padding:8px] [@container(max-width:_800px)]:[&_.dashboard]:[min-height:auto] [@container(max-width:_800px)]:[&_.dashboard]:[grid-template-rows:none]",
  // (max-width: 800px) / .dashboard > *
  "[@container(max-width:_800px)]:[&_.dashboard_>_*]:[width:100%]",
  // (max-width: 800px) / .left-stack
  "[@container(max-width:_800px)]:[&_.left-stack]:[width:100%] [@container(max-width:_800px)]:[&_.left-stack]:[min-height:auto]",
  // (max-width: 800px) / .mission-top
  "[@container(max-width:_800px)]:[&_.mission-top]:[flex-direction:column]",
  // (max-width: 800px) / .mission-actions .button
  "[@container(max-width:_800px)]:[&_.mission-actions_.button]:[flex:1] [@container(max-width:_800px)]:[&_.mission-actions_.button]:[justify-content:center]",
  // (max-width: 800px) / .mission-meta
  "[@container(max-width:_800px)]:[&_.mission-meta]:[grid-template-columns:1fr] [@container(max-width:_800px)]:[&_.mission-meta]:[gap:12px]",
  // (max-width: 800px) / .mission-meta > div
  "[@container(max-width:_800px)]:[&_.mission-meta_>_div]:[padding:0] [@container(max-width:_800px)]:[&_.mission-meta_>_div]:[border:0]",
  // (max-width: 800px) / .metric-grid
  "[@container(max-width:_800px)]:[&_.metric-grid]:[grid-template-columns:repeat(2,1fr)]",
  // (max-width: 480px) / .metric-grid
  "[@container(max-width:_480px)]:[&_.mission-profile_.metric-grid]:[grid-template-columns:1fr]",
  // (max-width: 480px) / .feed-head
  "[@container(max-width:_480px)]:[&_.feed-head]:[display:none]",
  // (max-width: 480px) / .feed-item
  "[@container(max-width:_480px)]:[&_.feed-table]:[table-layout:fixed]",
  // (max-width: 480px) / .report-link
  "[@container(max-width:_480px)]:[&_.report-link]:[justify-content:flex-start]",
  // (max-width: 480px) / .signal-alert
  "[@container(max-width:_480px)]:[&_.signal-alert]:[align-items:flex-start]",
  // (max-width: 480px) / .signal-alert button
  "[@container(max-width:_480px)]:[&_.signal-alert_button]:[display:none]",
  // (max-width: 480px) / .job-detail-grid
  "[@container(max-width:_480px)]:[&_.job-detail-grid]:[grid-template-columns:1fr]",
  // .globe-panel-heading
  "[&_.globe-panel-heading]:[padding:0_16px_10px] [&_.globe-panel-heading]:[border-bottom:1px_solid_#252530]",
  // .map-command
  "[&_.map-command]:[color:#686878] [&_.map-command]:[font:8px_'JetBrains_Mono',_monospace] [&_.map-command]:[letter-spacing:.08em]",
  // .globe-stage
  "[&_.globe-stage]:[min-height:632px] [&_.globe-stage]:[position:relative] [&_.globe-stage]:[overflow:hidden] [&_.globe-stage]:[background:radial-gradient(circle_at_50%_48%,_rgba(77,_42,_142,_.15),_transparent_42%),_#08080d]",
  // .globe-stage::before
  "[&_.globe-stage::before]:[content:''] [&_.globe-stage::before]:[position:absolute] [&_.globe-stage::before]:[inset:10%] [&_.globe-stage::before]:[z-index:1] [&_.globe-stage::before]:[pointer-events:none] [&_.globe-stage::before]:[border:1px_solid_rgba(139,_92,_246,_.08)] [&_.globe-stage::before]:[border-radius:50%] [&_.globe-stage::before]:[box-shadow:0_0_80px_rgba(89,_49,_166,_.12),_inset_0_0_80px_rgba(31,_16,_57,_.28)]",
  // .globe-stage .globe-canvas
  "[&_.globe-stage_.globe-canvas]:[position:absolute]! [&_.globe-stage_.globe-canvas]:[inset:0] [&_.globe-stage_.globe-canvas]:[z-index:4] [&_.globe-stage_.globe-canvas]:[transform:translateX(0)]",
  // .globe-stage canvas
  "[&_.globe-stage_canvas]:[display:block] [&_.globe-stage_canvas]:[cursor:grab]",
  // .globe-stage canvas:active
  "[&_.globe-stage_canvas:active]:[cursor:grabbing]",
  // .globe-stage .globe-heatmap
  "[&_.globe-stage_.globe-heatmap]:[position:absolute] [&_.globe-stage_.globe-heatmap]:[inset:0] [&_.globe-stage_.globe-heatmap]:[z-index:3] [&_.globe-stage_.globe-heatmap]:[width:100%] [&_.globe-stage_.globe-heatmap]:[height:100%] [&_.globe-stage_.globe-heatmap]:[pointer-events:none] [&_.globe-stage_.globe-heatmap]:[cursor:default] [&_.globe-stage_.globe-heatmap]:[opacity:.92]",
  // .globe-tooltip
  "[&_.globe-tooltip]:[min-width:145px] [&_.globe-tooltip]:[padding:8px_10px] [&_.globe-tooltip]:[border:1px_solid_#49356e] [&_.globe-tooltip]:[border-radius:5px] [&_.globe-tooltip]:[color:#efebff] [&_.globe-tooltip]:[background:rgba(14,_12,_23,_.95)] [&_.globe-tooltip]:[box-shadow:0_8px_22px_rgba(0,_0,_0,_.45)] [&_.globe-tooltip]:[font:9px_'JetBrains_Mono',_monospace]",
  // .globe-tooltip strong
  "[&_.globe-tooltip_strong]:[display:block]",
  // .globe-tooltip span
  "[&_.globe-tooltip_span]:[display:block] [&_.globe-tooltip_span]:[margin-top:4px] [&_.globe-tooltip_span]:[color:#88809e] [&_.globe-tooltip_span]:[font-size:8px]",
  // .globe-overlay-controls
  "[&_.globe-overlay-controls]:[position:absolute] [&_.globe-overlay-controls]:[top:14px] [&_.globe-overlay-controls]:[left:14px] [&_.globe-overlay-controls]:[z-index:5] [&_.globe-overlay-controls]:[display:flex] [&_.globe-overlay-controls]:[align-items:flex-start] [&_.globe-overlay-controls]:[gap:8px] [&_.globe-overlay-controls]:[max-width:calc(100%_-_28px)]",
  // .globe-legend
  "[&_.globe-legend]:[padding:8px_10px] [&_.globe-legend]:[display:flex] [&_.globe-legend]:[flex:0_0_auto] [&_.globe-legend]:[gap:14px] [&_.globe-legend]:[border:1px_solid_#252530] [&_.globe-legend]:[border-radius:5px] [&_.globe-legend]:[color:#777786] [&_.globe-legend]:[background:rgba(10,_10,_15,_.88)] [&_.globe-legend]:[font-size:8px] [&_.globe-legend]:[pointer-events:none]",
  // .globe-legend span
  "[&_.globe-legend_span]:[display:flex] [&_.globe-legend_span]:[align-items:center] [&_.globe-legend_span]:[gap:6px]",
  // .globe-legend i
  "[&_.globe-legend_i]:[width:6px] [&_.globe-legend_i]:[height:6px] [&_.globe-legend_i]:[border-radius:50%]",
  // .globe-legend .intercept
  "[&_.globe-legend_.intercept]:[background:#47f28f] [&_.globe-legend_.intercept]:[box-shadow:0_0_10px_#47f28f]",
  // .globe-legend .web
  "[&_.globe-legend_.web]:[background:#a573ff] [&_.globe-legend_.web]:[box-shadow:0_0_10px_#a573ff]",
  // .globe-legend .asset
  "[&_.globe-legend_.asset]:[background:#ff466d] [&_.globe-legend_.asset]:[box-shadow:0_0_10px_#ff466d]",
  // .source-filter-chips
  "[&_.source-filter-chips]:[display:flex] [&_.source-filter-chips]:[flex-wrap:wrap] [&_.source-filter-chips]:[gap:5px] [&_.source-filter-chips]:[padding:4px] [&_.source-filter-chips]:[border:1px_solid_#252530] [&_.source-filter-chips]:[border-radius:6px] [&_.source-filter-chips]:[background:rgba(10,_10,_15,_.88)] [&_.source-filter-chips]:[pointer-events:auto]",
  // .source-filter-chip
  "[&_.source-filter-chip]:[padding:5px_7px] [&_.source-filter-chip]:[border:1px_solid_#332d43] [&_.source-filter-chip]:[border-radius:999px] [&_.source-filter-chip]:[color:#777786] [&_.source-filter-chip]:[background:rgba(18,_16,_27,_.9)] [&_.source-filter-chip]:[font:8px_'JetBrains_Mono',_monospace] [&_.source-filter-chip]:[white-space:nowrap] [&_.source-filter-chip]:[cursor:pointer] [&_.source-filter-chip]:[transition:color_.18s_ease,_border-color_.18s_ease,_background_.18s_ease,_box-shadow_.18s_ease]",
  // .source-filter-chip:hover
  "[&_.source-filter-chip:hover]:[color:#c8b7ef] [&_.source-filter-chip:hover]:[border-color:#61459a]",
  // .source-filter-chip.active
  "[&_.source-filter-chip.active]:[color:#f0eaff] [&_.source-filter-chip.active]:[border-color:#8b5cf6] [&_.source-filter-chip.active]:[background:rgba(91,_52,_167,_.68)] [&_.source-filter-chip.active]:[box-shadow:0_0_12px_rgba(139,_92,_246,_.3)]",
  // .globe-status
  "[&_.globe-status]:[position:absolute] [&_.globe-status]:[top:14px] [&_.globe-status]:[right:14px] [&_.globe-status]:[z-index:5] [&_.globe-status]:[padding:8px_10px] [&_.globe-status]:[display:flex] [&_.globe-status]:[gap:12px] [&_.globe-status]:[border:1px_solid_#252530] [&_.globe-status]:[border-radius:5px] [&_.globe-status]:[color:#676778] [&_.globe-status]:[background:rgba(10,_10,_15,_.82)] [&_.globe-status]:[font:8px_'JetBrains_Mono',_monospace] [&_.globe-status]:[pointer-events:none]",
  // .status-orbit
  "[&_.status-orbit]:[color:#b39af0]",
  // .status-orbit i
  "[&_.status-orbit_i]:[width:6px] [&_.status-orbit_i]:[height:6px] [&_.status-orbit_i]:[display:inline-block] [&_.status-orbit_i]:[margin-right:5px] [&_.status-orbit_i]:[border-radius:50%] [&_.status-orbit_i]:[background:#a573ff] [&_.status-orbit_i]:[box-shadow:0_0_8px_#a573ff]",
  // .globe-stage .signal-alert
  "[&_.globe-stage_.signal-alert]:[z-index:5]",
  // .conductor-chat
  "[&_.conductor-chat]:[width:100%] [&_.conductor-chat]:[box-sizing:border-box] [&_.conductor-chat]:[margin-top:12px] [&_.conductor-chat]:[border:1px_solid_#252530] [&_.conductor-chat]:[border-radius:10px] [&_.conductor-chat]:[background:linear-gradient(150deg,_rgba(18,_18,_26,_.98),_rgba(10,_10,_15,_.98))] [&_.conductor-chat]:[box-shadow:0_12px_35px_rgba(0,_0,_0,_.18)]",
  // .conductor-chat-header
  "[&_.conductor-chat-header]:[min-height:58px] [&_.conductor-chat-header]:[padding:13px_16px] [&_.conductor-chat-header]:[display:flex] [&_.conductor-chat-header]:[align-items:center] [&_.conductor-chat-header]:[justify-content:space-between] [&_.conductor-chat-header]:[border-bottom:1px_solid_#252530]",
  // .conductor-chat-title
  "[&_.conductor-chat-title]:[display:flex] [&_.conductor-chat-title]:[align-items:center] [&_.conductor-chat-title]:[gap:9px]",
  // .conductor-chat-title h2
  "[&_.conductor-chat-title_h2]:[margin-top:4px] [&_.conductor-chat-title_h2]:[font-size:13px] [&_.conductor-chat-title_h2]:[font-weight:600]",
  // .conductor-status
  "[&_.conductor-status]:[width:8px] [&_.conductor-status]:[height:8px] [&_.conductor-status]:[display:grid] [&_.conductor-status]:[place-items:center] [&_.conductor-status]:[border-radius:50%] [&_.conductor-status]:[background:#a573ff] [&_.conductor-status]:[box-shadow:0_0_12px_#a573ff]",
  // .conductor-status i
  "[&_.conductor-status_i]:[width:3px] [&_.conductor-status_i]:[height:3px] [&_.conductor-status_i]:[border-radius:50%] [&_.conductor-status_i]:[background:#f1eaff]",
  // .conductor-icon
  "[&_.conductor-icon]:[color:#a573ff]",
  // .conductor-messages
  "[&_.conductor-messages]:[max-height:190px] [&_.conductor-messages]:[padding:14px_16px] [&_.conductor-messages]:[overflow-y:auto] [&_.conductor-messages]:[display:grid] [&_.conductor-messages]:[gap:10px] [&_.conductor-messages]:[scrollbar-color:#49356e_#111119]",
  // .conductor-message
  "[&_.conductor-message]:[max-width:100%] [&_.conductor-message]:[padding:9px_11px] [&_.conductor-message]:[border:1px_solid_#292934] [&_.conductor-message]:[border-radius:7px] [&_.conductor-message]:[color:#c8c6d2] [&_.conductor-message]:[background:#111119] [&_.conductor-message]:[font-size:10px] [&_.conductor-message]:[line-height:1.55]",
  // .conductor-message.operator
  "[&_.conductor-message.operator]:[justify-self:end] [&_.conductor-message.operator]:[color:#eeeaff] [&_.conductor-message.operator]:[border-color:#51388a] [&_.conductor-message.operator]:[background:rgba(79,_42,_168,_.32)]",
  // .conductor-message-label
  "[&_.conductor-message-label]:[display:block] [&_.conductor-message-label]:[margin-bottom:5px] [&_.conductor-message-label]:[color:#8e78bd] [&_.conductor-message-label]:[font:8px_'JetBrains_Mono',_monospace] [&_.conductor-message-label]:[letter-spacing:.12em]",
  // .conductor-message.operator .conductor-message-label
  "[&_.conductor-message.operator_.conductor-message-label]:[color:#c0a7ff]",
  // .conductor-message div span
  "[&_.conductor-message_div_span]:[display:block]",
  // .conductor-bullet
  "[&_.conductor-bullet]:[color:#aaa0c8]",
  // .conductor-prompts
  "[&_.conductor-prompts]:[padding:0_16px_10px] [&_.conductor-prompts]:[display:flex] [&_.conductor-prompts]:[gap:7px]",
  // .conductor-prompts button
  "[&_.conductor-prompts_button]:[flex:1] [&_.conductor-prompts_button]:[padding:6px_8px] [&_.conductor-prompts_button]:[display:flex] [&_.conductor-prompts_button]:[align-items:center] [&_.conductor-prompts_button]:[gap:5px] [&_.conductor-prompts_button]:[border:1px_solid_#33254d] [&_.conductor-prompts_button]:[border-radius:5px] [&_.conductor-prompts_button]:[color:#a98bdf] [&_.conductor-prompts_button]:[background:#15121d] [&_.conductor-prompts_button]:[font-size:8px] [&_.conductor-prompts_button]:[cursor:pointer]",
  // .conductor-prompts button:hover
  "[&_.conductor-prompts_button:hover]:[border-color:#8058c6] [&_.conductor-prompts_button:hover]:[color:#d0bbf8]",
  // .conductor-composer
  "[&_.conductor-composer]:[margin:0_16px_16px] [&_.conductor-composer]:[height:40px] [&_.conductor-composer]:[display:flex] [&_.conductor-composer]:[align-items:center] [&_.conductor-composer]:[border:1px_solid_#30283d] [&_.conductor-composer]:[border-radius:6px] [&_.conductor-composer]:[background:#0d0d13]",
  // .conductor-composer:focus-within
  "[&_.conductor-composer:focus-within]:[border-color:#7043cc] [&_.conductor-composer:focus-within]:[box-shadow:0_0_0_2px_rgba(139,_92,_246,_.1)]",
  // .conductor-composer input
  "[&_.conductor-composer_input]:[min-width:0] [&_.conductor-composer_input]:[flex:1] [&_.conductor-composer_input]:[height:100%] [&_.conductor-composer_input]:[padding:0_11px] [&_.conductor-composer_input]:[outline:0] [&_.conductor-composer_input]:[border:0] [&_.conductor-composer_input]:[color:#e8e3f2] [&_.conductor-composer_input]:[background:transparent] [&_.conductor-composer_input]:[font-size:10px]",
  // .conductor-composer input::placeholder
  "[&_.conductor-composer_input::placeholder]:[color:#686878]",
  // .conductor-composer button
  "[&_.conductor-composer_button]:[height:100%] [&_.conductor-composer_button]:[padding:0_11px] [&_.conductor-composer_button]:[display:flex] [&_.conductor-composer_button]:[align-items:center] [&_.conductor-composer_button]:[gap:5px] [&_.conductor-composer_button]:[border:0] [&_.conductor-composer_button]:[border-left:1px_solid_#30283d] [&_.conductor-composer_button]:[color:#eee8ff] [&_.conductor-composer_button]:[background:#4f2aa8] [&_.conductor-composer_button]:[font-size:9px] [&_.conductor-composer_button]:[cursor:pointer]",
  // .conductor-composer button:hover
  "[&_.conductor-composer_button:hover]:[background:#6439c7]",
  // (max-width: 800px) / .globe-stage
  "[@container(max-width:_800px)]:[&_.globe-stage]:[min-height:480px]",
  // (max-width: 800px) / .globe-overlay-controls
  "[@container(max-width:_800px)]:[&_.globe-overlay-controls]:[right:10px] [@container(max-width:_800px)]:[&_.globe-overlay-controls]:[max-width:calc(100%_-_20px)] [@container(max-width:_800px)]:[&_.globe-overlay-controls]:[flex-direction:column]",
  // (max-width: 800px) / .globe-legend
  "[@container(max-width:_800px)]:[&_.globe-legend]:[flex-wrap:wrap]",
  // (max-width: 800px) / .source-filter-chips
  "[@container(max-width:_800px)]:[&_.source-filter-chips]:[max-width:100%]",
  // (max-width: 800px) / .globe-status
  "[@container(max-width:_800px)]:[&_.globe-status]:[display:none]",
  // (max-width: 480px) / .globe-stage
  "[@container(max-width:_480px)]:[&_.globe-stage]:[min-height:430px]",
  // (max-width: 480px) / .globe-overlay-controls
  "[@container(max-width:_480px)]:[&_.globe-overlay-controls]:[top:10px] [@container(max-width:_480px)]:[&_.globe-overlay-controls]:[left:10px] [@container(max-width:_480px)]:[&_.globe-overlay-controls]:[right:10px] [@container(max-width:_480px)]:[&_.globe-overlay-controls]:[max-width:none]",
  // (max-width: 480px) / .globe-legend
  "[@container(max-width:_480px)]:[&_.globe-legend]:[gap:8px] [@container(max-width:_480px)]:[&_.globe-legend]:[font-size:7px]",
  // (max-width: 480px) / .source-filter-chip
  "[@container(max-width:_480px)]:[&_.source-filter-chip]:[padding:4px_6px] [@container(max-width:_480px)]:[&_.source-filter-chip]:[font-size:7px]",
  // (max-width: 480px) / .conductor-composer
  "[@container(max-width:_480px)]:[&_.conductor-composer]:[margin-right:10px] [@container(max-width:_480px)]:[&_.conductor-composer]:[margin-left:10px]",
  // (max-width: 480px) / .conductor-chat-header
  "[@container(max-width:_480px)]:[&_.conductor-chat-header]:[padding-right:10px] [@container(max-width:_480px)]:[&_.conductor-chat-header]:[padding-left:10px]",
  // (max-width: 480px) / .conductor-messages
  "[@container(max-width:_480px)]:[&_.conductor-messages]:[padding-right:10px] [@container(max-width:_480px)]:[&_.conductor-messages]:[padding-left:10px]",
  // (max-width: 480px) / .conductor-prompts
  "[@container(max-width:_480px)]:[&_.conductor-prompts]:[padding-right:10px] [@container(max-width:_480px)]:[&_.conductor-prompts]:[padding-left:10px]",
  // .map-header-actions
  "[&_.map-header-actions]:[display:flex] [&_.map-header-actions]:[align-items:center] [&_.map-header-actions]:[gap:8px]",
  // .globe-expand-button
  "[&_.globe-expand-button]:[display:inline-flex] [&_.globe-expand-button]:[align-items:center] [&_.globe-expand-button]:[justify-content:center] [&_.globe-expand-button]:[border:1px_solid_#332d43] [&_.globe-expand-button]:[color:#88809e] [&_.globe-expand-button]:[background:rgba(10,_10,_15,_.82)] [&_.globe-expand-button]:[cursor:pointer] [&_.globe-expand-button]:[width:25px] [&_.globe-expand-button]:[height:25px] [&_.globe-expand-button]:[border-radius:5px] [&_.globe-expand-button]:[font-size:13px]",
  // .globe-minimize-button
  "[&_.globe-minimize-button]:[display:inline-flex] [&_.globe-minimize-button]:[align-items:center] [&_.globe-minimize-button]:[justify-content:center] [&_.globe-minimize-button]:[border:1px_solid_#332d43] [&_.globe-minimize-button]:[color:#b8a6df] [&_.globe-minimize-button]:[background:rgba(10,_10,_15,_.82)] [&_.globe-minimize-button]:[cursor:pointer] [&_.globe-minimize-button]:[gap:6px] [&_.globe-minimize-button]:[padding:7px_10px] [&_.globe-minimize-button]:[border-radius:5px] [&_.globe-minimize-button]:[font:9px_'JetBrains_Mono',_monospace]",
  // .globe-close-button
  "[&_.globe-close-button]:[display:inline-flex] [&_.globe-close-button]:[align-items:center] [&_.globe-close-button]:[justify-content:center] [&_.globe-close-button]:[border:1px_solid_#332d43] [&_.globe-close-button]:[color:#88809e] [&_.globe-close-button]:[background:rgba(10,_10,_15,_.82)] [&_.globe-close-button]:[cursor:pointer] [&_.globe-close-button]:[width:24px] [&_.globe-close-button]:[height:24px] [&_.globe-close-button]:[border-radius:4px]",
  // .globe-expand-button:hover
  "[&_.globe-expand-button:hover]:[color:#eee8ff] [&_.globe-expand-button:hover]:[border-color:#8058c6] [&_.globe-expand-button:hover]:[background:rgba(79,_42,_168,_.35)]",
  // .globe-minimize-button:hover
  "[&_.globe-minimize-button:hover]:[color:#eee8ff] [&_.globe-minimize-button:hover]:[border-color:#8058c6] [&_.globe-minimize-button:hover]:[background:rgba(79,_42,_168,_.35)]",
  // .globe-close-button:hover
  "[&_.globe-close-button:hover]:[color:#eee8ff] [&_.globe-close-button:hover]:[border-color:#8058c6] [&_.globe-close-button:hover]:[background:rgba(79,_42,_168,_.35)]",
  // .globe-expanded-toolbar
  "[&_.globe-expanded-toolbar]:[position:absolute] [&_.globe-expanded-toolbar]:[top:18px] [&_.globe-expanded-toolbar]:[left:22px] [&_.globe-expanded-toolbar]:[right:22px] [&_.globe-expanded-toolbar]:[z-index:8] [&_.globe-expanded-toolbar]:[display:flex] [&_.globe-expanded-toolbar]:[align-items:center] [&_.globe-expanded-toolbar]:[justify-content:space-between] [&_.globe-expanded-toolbar]:[color:#8e78bd] [&_.globe-expanded-toolbar]:[font:9px_'JetBrains_Mono',_monospace] [&_.globe-expanded-toolbar]:[letter-spacing:.1em]",
  // .globe-cluster-details
  "[&_.globe-cluster-details]:[position:absolute] [&_.globe-cluster-details]:[top:62px] [&_.globe-cluster-details]:[right:22px] [&_.globe-cluster-details]:[z-index:9] [&_.globe-cluster-details]:[width:min(290px,_calc(100%_-_44px))] [&_.globe-cluster-details]:[padding:15px] [&_.globe-cluster-details]:[border:1px_solid_#49356e] [&_.globe-cluster-details]:[border-radius:8px] [&_.globe-cluster-details]:[color:#b9b3c9] [&_.globe-cluster-details]:[background:rgba(12,_10,_20,_.96)] [&_.globe-cluster-details]:[box-shadow:0_18px_45px_rgba(0,_0,_0,_.42)] [&_.globe-cluster-details]:[font:9px_'JetBrains_Mono',_monospace]",
  // .globe-cluster-details-header
  "[&_.globe-cluster-details-header]:[display:flex] [&_.globe-cluster-details-header]:[align-items:flex-start] [&_.globe-cluster-details-header]:[justify-content:space-between] [&_.globe-cluster-details-header]:[padding-bottom:12px] [&_.globe-cluster-details-header]:[border-bottom:1px_solid_#292333]",
  // .globe-cluster-details-header strong
  "[&_.globe-cluster-details-header_strong]:[display:block] [&_.globe-cluster-details-header_strong]:[margin-top:5px] [&_.globe-cluster-details-header_strong]:[color:#eee8ff] [&_.globe-cluster-details-header_strong]:[font-size:11px]",
  // .globe-cluster-kicker
  "[&_.globe-cluster-kicker]:[display:block] [&_.globe-cluster-kicker]:[color:#8e78bd] [&_.globe-cluster-kicker]:[font-size:8px] [&_.globe-cluster-kicker]:[letter-spacing:.1em]",
  // .cluster-volume
  "[&_.cluster-volume]:[padding:14px_0] [&_.cluster-volume]:[border-bottom:1px_solid_#292333] [&_.cluster-volume]:[display:grid] [&_.cluster-volume]:[grid-template-columns:1fr_auto] [&_.cluster-volume]:[gap:4px_10px]",
  // .cluster-breakdown
  "[&_.cluster-breakdown]:[padding:14px_0] [&_.cluster-breakdown]:[border-bottom:1px_solid_#292333]",
  // .cluster-detail-line
  "[&_.cluster-detail-line]:[padding:14px_0] [&_.cluster-detail-line]:[border-bottom:1px_solid_#292333] [&_.cluster-detail-line]:[display:grid] [&_.cluster-detail-line]:[gap:6px]",
  // .cluster-volume span
  "[&_.cluster-volume_span]:[color:#777786]",
  // .cluster-volume small
  "[&_.cluster-volume_small]:[color:#777786] [&_.cluster-volume_small]:[grid-column:1_/_-1] [&_.cluster-volume_small]:[font-size:7px]",
  // .cluster-detail-line span
  "[&_.cluster-detail-line_span]:[color:#777786]",
  // .cluster-volume strong
  "[&_.cluster-volume_strong]:[color:#f0eaff] [&_.cluster-volume_strong]:[font-size:18px] [&_.cluster-volume_strong]:[text-align:right]",
  // .cluster-bar-row
  "[&_.cluster-bar-row]:[margin-top:10px]",
  // .cluster-bar-row > div
  "[&_.cluster-bar-row_>_div]:[display:flex] [&_.cluster-bar-row_>_div]:[justify-content:space-between]",
  // .cluster-bar-row b
  "[&_.cluster-bar-row_b]:[color:#c9b6f3] [&_.cluster-bar-row_b]:[font-weight:400]",
  // .cluster-bar-row i
  "[&_.cluster-bar-row_i]:[display:block] [&_.cluster-bar-row_i]:[height:3px] [&_.cluster-bar-row_i]:[margin-top:5px] [&_.cluster-bar-row_i]:[overflow:hidden] [&_.cluster-bar-row_i]:[border-radius:999px] [&_.cluster-bar-row_i]:[background:#25202f]",
  // .cluster-bar-row em
  "[&_.cluster-bar-row_em]:[display:block] [&_.cluster-bar-row_em]:[height:100%] [&_.cluster-bar-row_em]:[border-radius:inherit] [&_.cluster-bar-row_em]:[background:linear-gradient(90deg,_#6843b8,_#d34bca)]",
  // .cluster-detail-line strong
  "[&_.cluster-detail-line_strong]:[color:#eee8ff] [&_.cluster-detail-line_strong]:[font-weight:400]",
  // .cluster-timestamps
  "[&_.cluster-timestamps]:[padding-top:14px]",
  // .cluster-timestamps > div
  "[&_.cluster-timestamps_>_div]:[display:flex] [&_.cluster-timestamps_>_div]:[align-items:center] [&_.cluster-timestamps_>_div]:[gap:7px] [&_.cluster-timestamps_>_div]:[margin-top:9px] [&_.cluster-timestamps_>_div]:[color:#aaa0b9]",
  // .cluster-timestamps i
  "[&_.cluster-timestamps_i]:[width:5px] [&_.cluster-timestamps_i]:[height:5px] [&_.cluster-timestamps_i]:[border-radius:50%] [&_.cluster-timestamps_i]:[background:#a573ff]",
  // .map-panel-expanded .globe-stage
  "[&_.map-panel-expanded_.globe-stage]:[position:fixed] [&_.map-panel-expanded_.globe-stage]:[inset:0] [&_.map-panel-expanded_.globe-stage]:[z-index:100] [&_.map-panel-expanded_.globe-stage]:[min-height:100vh] [&_.map-panel-expanded_.globe-stage]:[background:radial-gradient(circle_at_50%_48%,_rgba(77,_42,_142,_.22),_transparent_46%),_rgba(5,_5,_10,_.98)] [&_.map-panel-expanded_.globe-stage]:[box-shadow:0_0_0_100vmax_rgba(3,_3,_7,_.86)]",
  // .mission-timeline-panel
  "[&_.mission-timeline-panel]:[grid-column:1_/_-1] [&_.mission-timeline-panel]:[height:100%] [&_.mission-timeline-panel]:[align-self:stretch] [&_.mission-timeline-panel]:[min-height:0]",
  // .timeline-connection
  "[&_.timeline-connection]:[display:flex] [&_.timeline-connection]:[align-items:center] [&_.timeline-connection]:[gap:6px] [&_.timeline-connection]:[color:#777786] [&_.timeline-connection]:[font:8px_'JetBrains_Mono',_monospace]",
  // .timeline-connection i
  "[&_.timeline-connection_i]:[width:6px] [&_.timeline-connection_i]:[height:6px] [&_.timeline-connection_i]:[border-radius:50%] [&_.timeline-connection_i]:[background:#a573ff] [&_.timeline-connection_i]:[box-shadow:0_0_9px_#a573ff]",
  // .timeline-connection.connected
  "[&_.timeline-connection.connected]:[color:#47f28f]",
  // .timeline-connection.connected i
  "[&_.timeline-connection.connected_i]:[background:#47f28f] [&_.timeline-connection.connected_i]:[box-shadow:0_0_9px_#47f28f]",
  // .timeline-track
  "[&_.timeline-track]:[display:grid] [&_.timeline-track]:[grid-template-columns:repeat(auto-fit,minmax(170px,1fr))] [&_.timeline-track]:[padding:24px_20px_20px]",
  // .timeline-event
  "[&_.timeline-event]:[position:relative] [&_.timeline-event]:[min-width:0] [&_.timeline-event]:[padding:0_10px] [&_.timeline-event]:[display:grid] [&_.timeline-event]:[grid-template-columns:30px_1fr] [&_.timeline-event]:[gap:10px] [&_.timeline-event]:[border:0] [&_.timeline-event]:[color:inherit] [&_.timeline-event]:[background:transparent] [&_.timeline-event]:[text-align:left] [&_.timeline-event]:[cursor:pointer]",
  // .timeline-line
  "[&_.timeline-line]:[position:absolute] [&_.timeline-line]:[top:14px] [&_.timeline-line]:[right:-50%] [&_.timeline-line]:[left:30px] [&_.timeline-line]:[height:1px] [&_.timeline-line]:[background:#292934]",
  // .timeline-line i
  "[&_.timeline-line_i]:[display:block] [&_.timeline-line_i]:[width:0] [&_.timeline-line_i]:[height:100%] [&_.timeline-line_i]:[background:linear-gradient(90deg,_#8b5cf6,_#47f28f)] [&_.timeline-line_i]:[transition:width_.3s_ease]",
  // .timeline-event.active .timeline-line i
  "[&_.timeline-event.active_.timeline-line_i]:[width:100%]",
  // .timeline-event.selected .timeline-line i
  "[&_.timeline-event.selected_.timeline-line_i]:[width:100%]",
  // .timeline-event:last-child .timeline-line
  "[&_.timeline-event:last-child_.timeline-line]:[display:none]",
  // .timeline-node
  "[&_.timeline-node]:[position:relative] [&_.timeline-node]:[z-index:1] [&_.timeline-node]:[width:28px] [&_.timeline-node]:[height:28px] [&_.timeline-node]:[display:grid] [&_.timeline-node]:[place-items:center] [&_.timeline-node]:[border:1px_solid_#34313f] [&_.timeline-node]:[border-radius:50%] [&_.timeline-node]:[color:#777786] [&_.timeline-node]:[background:#111119] [&_.timeline-node]:[font-size:12px] [&_.timeline-node]:[transition:.2s_ease]",
  // .timeline-event.active .timeline-node
  "[&_.timeline-event.active_.timeline-node]:[color:#eee8ff] [&_.timeline-event.active_.timeline-node]:[border-color:#8b5cf6] [&_.timeline-event.active_.timeline-node]:[background:#4f2aa8] [&_.timeline-event.active_.timeline-node]:[box-shadow:0_0_18px_rgba(139,_92,_246,_.35)]",
  // .timeline-event.selected .timeline-node
  "[&_.timeline-event.selected_.timeline-node]:[color:#eee8ff] [&_.timeline-event.selected_.timeline-node]:[border-color:#8b5cf6] [&_.timeline-event.selected_.timeline-node]:[background:#4f2aa8] [&_.timeline-event.selected_.timeline-node]:[box-shadow:0_0_18px_rgba(139,_92,_246,_.35)]",
  // .timeline-event:first-child .timeline-node
  "[&_.timeline-event:first-child_.timeline-node]:[color:#47f28f] [&_.timeline-event:first-child_.timeline-node]:[border-color:#377a59] [&_.timeline-event:first-child_.timeline-node]:[background:#10261b]",
  // .timeline-event-content
  "[&_.timeline-event-content]:[min-width:0] [&_.timeline-event-content]:[padding-bottom:3px]",
  // .timeline-event-top
  "[&_.timeline-event-top]:[display:flex] [&_.timeline-event-top]:[align-items:center] [&_.timeline-event-top]:[justify-content:space-between] [&_.timeline-event-top]:[gap:8px]",
  // .timeline-event-footer
  "[&_.timeline-event-footer]:[display:flex] [&_.timeline-event-footer]:[align-items:center] [&_.timeline-event-footer]:[justify-content:space-between] [&_.timeline-event-footer]:[gap:8px] [&_.timeline-event-footer]:[color:#686878] [&_.timeline-event-footer]:[font:8px_'JetBrains_Mono',_monospace] [&_.timeline-event-footer]:[opacity:.8]",
  // .timeline-phase
  "[&_.timeline-phase]:[color:#a98bdf] [&_.timeline-phase]:[font:8px_'JetBrains_Mono',_monospace] [&_.timeline-phase]:[text-transform:uppercase]",
  // .timeline-time
  "[&_.timeline-time]:[color:#686878] [&_.timeline-time]:[font:8px_'JetBrains_Mono',_monospace]",
  // .timeline-event strong
  "[&_.timeline-event_strong]:[display:block] [&_.timeline-event_strong]:[margin:8px_0_5px] [&_.timeline-event_strong]:[overflow:hidden] [&_.timeline-event_strong]:[color:#dedbe8] [&_.timeline-event_strong]:[font-size:11px] [&_.timeline-event_strong]:[font-weight:600] [&_.timeline-event_strong]:[text-overflow:ellipsis] [&_.timeline-event_strong]:[white-space:nowrap]",
  // .timeline-description
  "[&_.timeline-description]:[display:block] [&_.timeline-description]:[min-height:28px] [&_.timeline-description]:[color:#777786] [&_.timeline-description]:[font-size:9px] [&_.timeline-description]:[line-height:1.45]",
  // .timeline-progress
  "[&_.timeline-progress]:[height:3px] [&_.timeline-progress]:[display:block] [&_.timeline-progress]:[margin:12px_0_7px] [&_.timeline-progress]:[overflow:hidden] [&_.timeline-progress]:[border-radius:4px] [&_.timeline-progress]:[background:#282832]",
  // .timeline-progress i
  "[&_.timeline-progress_i]:[display:block] [&_.timeline-progress_i]:[height:100%] [&_.timeline-progress_i]:[border-radius:inherit] [&_.timeline-progress_i]:[background:linear-gradient(90deg,_#6537c4,_#a573ff)] [&_.timeline-progress_i]:[box-shadow:0_0_9px_rgba(139,_92,_246,_.7)]",
  // .timeline-event:first-child .timeline-progress i
  "[&_.timeline-event:first-child_.timeline-progress_i]:[background:linear-gradient(90deg,_#238b54,_#47f28f)] [&_.timeline-event:first-child_.timeline-progress_i]:[box-shadow:0_0_9px_rgba(71,_242,_143,_.55)]",
  // .timeline-event-footer svg
  "[&_.timeline-event-footer_svg]:[color:#8b67d6]",
  // .timeline-drilldown
  "[&_.timeline-drilldown]:[margin:0_20px_20px] [&_.timeline-drilldown]:[padding:16px_18px] [&_.timeline-drilldown]:[border:1px_solid_#302b3d] [&_.timeline-drilldown]:[border-radius:8px] [&_.timeline-drilldown]:[background:linear-gradient(135deg,_rgba(24,_20,_35,_.96),_rgba(14,_14,_22,_.98))] [&_.timeline-drilldown]:[box-shadow:inset_0_1px_rgba(255,_255,_255,_.03)]",
  // .timeline-drilldown-header
  "[&_.timeline-drilldown-header]:[display:flex] [&_.timeline-drilldown-header]:[align-items:center] [&_.timeline-drilldown-header]:[justify-content:space-between] [&_.timeline-drilldown-header]:[gap:16px]",
  // .timeline-drilldown-title
  "[&_.timeline-drilldown-title]:[display:flex] [&_.timeline-drilldown-title]:[align-items:center] [&_.timeline-drilldown-title]:[gap:10px]",
  // .timeline-drilldown-icon
  "[&_.timeline-drilldown-icon]:[width:28px] [&_.timeline-drilldown-icon]:[height:28px] [&_.timeline-drilldown-icon]:[display:grid] [&_.timeline-drilldown-icon]:[place-items:center] [&_.timeline-drilldown-icon]:[border:1px_solid_#6944a5] [&_.timeline-drilldown-icon]:[border-radius:6px] [&_.timeline-drilldown-icon]:[color:#b28aff] [&_.timeline-drilldown-icon]:[background:rgba(139,_92,_246,_.14)]",
  // .timeline-drilldown-kicker
  "[&_.timeline-drilldown-kicker]:[color:#81788e] [&_.timeline-drilldown-kicker]:[font:8px_'JetBrains_Mono',_monospace] [&_.timeline-drilldown-kicker]:[letter-spacing:.08em]",
  // .timeline-drilldown-metric span
  "[&_.timeline-drilldown-metric_span]:[color:#81788e] [&_.timeline-drilldown-metric_span]:[font:8px_'JetBrains_Mono',_monospace] [&_.timeline-drilldown-metric_span]:[letter-spacing:.08em]",
  // .timeline-drilldown-metric small
  "[&_.timeline-drilldown-metric_small]:[color:#81788e] [&_.timeline-drilldown-metric_small]:[font:8px_'JetBrains_Mono',_monospace] [&_.timeline-drilldown-metric_small]:[letter-spacing:0] [&_.timeline-drilldown-metric_small]:[display:block]",
  // .timeline-drilldown-title h3
  "[&_.timeline-drilldown-title_h3]:[margin:3px_0_0] [&_.timeline-drilldown-title_h3]:[color:#eee8f7] [&_.timeline-drilldown-title_h3]:[font-size:13px] [&_.timeline-drilldown-title_h3]:[font-weight:600]",
  // .timeline-drilldown-close
  "[&_.timeline-drilldown-close]:[display:grid] [&_.timeline-drilldown-close]:[width:26px] [&_.timeline-drilldown-close]:[height:26px] [&_.timeline-drilldown-close]:[place-items:center] [&_.timeline-drilldown-close]:[border:1px_solid_#383342] [&_.timeline-drilldown-close]:[border-radius:5px] [&_.timeline-drilldown-close]:[color:#8c8797] [&_.timeline-drilldown-close]:[background:transparent] [&_.timeline-drilldown-close]:[cursor:pointer]",
  // .timeline-drilldown-close:hover
  "[&_.timeline-drilldown-close:hover]:[color:#eee8f7] [&_.timeline-drilldown-close:hover]:[border-color:#8b5cf6]",
  // .timeline-drilldown-grid
  "[&_.timeline-drilldown-grid]:[display:grid] [&_.timeline-drilldown-grid]:[grid-template-columns:minmax(180px,_1.4fr)_repeat(2,_minmax(120px,_1fr))] [&_.timeline-drilldown-grid]:[gap:20px] [&_.timeline-drilldown-grid]:[margin-top:16px]",
  // .timeline-drilldown-summary p
  "[&_.timeline-drilldown-summary_p]:[max-width:460px] [&_.timeline-drilldown-summary_p]:[margin:9px_0_0] [&_.timeline-drilldown-summary_p]:[color:#aaa4b6] [&_.timeline-drilldown-summary_p]:[font-size:10px] [&_.timeline-drilldown-summary_p]:[line-height:1.5]",
  // .timeline-drilldown-status
  "[&_.timeline-drilldown-status]:[color:#47f28f] [&_.timeline-drilldown-status]:[font:8px_'JetBrains_Mono',_monospace] [&_.timeline-drilldown-status]:[letter-spacing:.06em]",
  // .timeline-drilldown-status i
  "[&_.timeline-drilldown-status_i]:[display:inline-block] [&_.timeline-drilldown-status_i]:[width:5px] [&_.timeline-drilldown-status_i]:[height:5px] [&_.timeline-drilldown-status_i]:[margin-right:5px] [&_.timeline-drilldown-status_i]:[border-radius:50%] [&_.timeline-drilldown-status_i]:[background:currentColor] [&_.timeline-drilldown-status_i]:[box-shadow:0_0_7px_currentColor]",
  // .timeline-drilldown-metric
  "[&_.timeline-drilldown-metric]:[padding-left:16px] [&_.timeline-drilldown-metric]:[border-left:1px_solid_#302b3d]",
  // .timeline-drilldown-metric strong
  "[&_.timeline-drilldown-metric_strong]:[display:block] [&_.timeline-drilldown-metric_strong]:[margin:7px_0_6px] [&_.timeline-drilldown-metric_strong]:[color:#eee8f7] [&_.timeline-drilldown-metric_strong]:[font:18px_'JetBrains_Mono',_monospace]",
  // .timeline-drilldown-metric > i
  "[&_.timeline-drilldown-metric_>_i]:[display:block] [&_.timeline-drilldown-metric_>_i]:[height:3px] [&_.timeline-drilldown-metric_>_i]:[overflow:hidden] [&_.timeline-drilldown-metric_>_i]:[border-radius:3px] [&_.timeline-drilldown-metric_>_i]:[background:#2c2834]",
  // .timeline-drilldown-metric > i b
  "[&_.timeline-drilldown-metric_>_i_b]:[display:block] [&_.timeline-drilldown-metric_>_i_b]:[height:100%] [&_.timeline-drilldown-metric_>_i_b]:[border-radius:inherit] [&_.timeline-drilldown-metric_>_i_b]:[background:linear-gradient(90deg,_#8b5cf6,_#47f28f)]",
  // .timeline-drilldown-details
  "[&_.timeline-drilldown-details]:[display:grid] [&_.timeline-drilldown-details]:[grid-template-columns:repeat(3,_minmax(0,_1fr))] [&_.timeline-drilldown-details]:[gap:10px_18px] [&_.timeline-drilldown-details]:[margin:18px_0_0] [&_.timeline-drilldown-details]:[padding:12px_0_0] [&_.timeline-drilldown-details]:[border-top:1px_solid_#302b3d] [&_.timeline-drilldown-details]:[list-style:none]",
  // .timeline-drilldown-details li
  "[&_.timeline-drilldown-details_li]:[display:flex] [&_.timeline-drilldown-details_li]:[align-items:flex-start] [&_.timeline-drilldown-details_li]:[gap:7px] [&_.timeline-drilldown-details_li]:[color:#9992a8] [&_.timeline-drilldown-details_li]:[font-size:9px] [&_.timeline-drilldown-details_li]:[line-height:1.45]",
  // .timeline-drilldown-details svg
  "[&_.timeline-drilldown-details_svg]:[flex:0_0_auto] [&_.timeline-drilldown-details_svg]:[margin-top:1px] [&_.timeline-drilldown-details_svg]:[color:#47f28f] [&_.timeline-drilldown-details_svg]:[font-size:11px]",
  // (max-width: 800px) / .timeline-track
  "[@container(max-width:_800px)]:[&_.timeline-track]:[grid-template-columns:1fr] [@container(max-width:_800px)]:[&_.timeline-track]:[gap:0] [@container(max-width:_800px)]:[&_.timeline-track]:[padding:18px_14px]",
  // (max-width: 800px) / .timeline-event
  "[@container(max-width:_800px)]:[&_.timeline-event]:[grid-template-columns:30px_1fr] [@container(max-width:_800px)]:[&_.timeline-event]:[padding:0_0_18px]",
  // (max-width: 800px) / .timeline-line
  "[@container(max-width:_800px)]:[&_.timeline-line]:[top:28px] [@container(max-width:_800px)]:[&_.timeline-line]:[right:auto] [@container(max-width:_800px)]:[&_.timeline-line]:[bottom:0] [@container(max-width:_800px)]:[&_.timeline-line]:[left:14px] [@container(max-width:_800px)]:[&_.timeline-line]:[width:1px] [@container(max-width:_800px)]:[&_.timeline-line]:[height:auto]",
  // (max-width: 800px) / .timeline-line i
  "[@container(max-width:_800px)]:[&_.timeline-line_i]:[width:100%] [@container(max-width:_800px)]:[&_.timeline-line_i]:[height:0]",
  // (max-width: 800px) / .timeline-event.active .timeline-line i
  "[@container(max-width:_800px)]:[&_.timeline-event.active_.timeline-line_i]:[height:100%]",
  // (max-width: 800px) / .timeline-event.selected .timeline-line i
  "[@container(max-width:_800px)]:[&_.timeline-event.selected_.timeline-line_i]:[height:100%]",
  // (max-width: 800px) / .timeline-event:last-child
  "[@container(max-width:_800px)]:[&_.timeline-event:last-child]:[padding-bottom:0]",
  // (max-width: 800px) / .timeline-event:last-child .timeline-line
  "[@container(max-width:_800px)]:[&_.timeline-event:last-child_.timeline-line]:[display:none]",
  // (max-width: 800px) / .timeline-drilldown
  "[@container(max-width:_800px)]:[&_.timeline-drilldown]:[margin:0_14px_14px]",
  // (max-width: 800px) / .timeline-drilldown-grid
  "[@container(max-width:_800px)]:[&_.timeline-drilldown-grid]:[grid-template-columns:1fr]",
  // (max-width: 800px) / .timeline-drilldown-details
  "[@container(max-width:_800px)]:[&_.timeline-drilldown-details]:[grid-template-columns:1fr]",
  // (max-width: 800px) / .timeline-drilldown-metric
  "[@container(max-width:_800px)]:[&_.timeline-drilldown-metric]:[padding:10px_0_0] [@container(max-width:_800px)]:[&_.timeline-drilldown-metric]:[border-top:1px_solid_#302b3d] [@container(max-width:_800px)]:[&_.timeline-drilldown-metric]:[border-left:0]",
  // .alert-rules-panel
  "[&_.alert-rules-panel]:[min-height:0]",
  // .alert-rules-panel .panel-header
  "[&_.alert-rules-panel_.panel-header]:[min-height:52px]",
  // .alert-rules-status
  "[&_.alert-rules-status]:[padding:10px_12px] [&_.alert-rules-status]:[display:flex] [&_.alert-rules-status]:[align-items:center] [&_.alert-rules-status]:[justify-content:space-between] [&_.alert-rules-status]:[gap:8px] [&_.alert-rules-status]:[border-bottom:1px_solid_#1e1e27] [&_.alert-rules-status]:[color:#696979] [&_.alert-rules-status]:[font:8px_'JetBrains_Mono',_monospace]",
  // .alert-rules-status span
  "[&_.alert-rules-status_span]:[display:flex] [&_.alert-rules-status_span]:[align-items:center] [&_.alert-rules-status_span]:[gap:6px]",
  // .alert-rules-status i
  "[&_.alert-rules-status_i]:[width:5px] [&_.alert-rules-status_i]:[height:5px] [&_.alert-rules-status_i]:[display:inline-block] [&_.alert-rules-status_i]:[border-radius:50%] [&_.alert-rules-status_i]:[background:#666676]",
  // .alert-rules-status b
  "[&_.alert-rules-status_b]:[color:#8b67d6] [&_.alert-rules-status_b]:[font-size:7px] [&_.alert-rules-status_b]:[font-weight:500] [&_.alert-rules-status_b]:[white-space:nowrap]",
  // .alert-rules-footer b
  "[&_.alert-rules-footer_b]:[color:#8b67d6] [&_.alert-rules-footer_b]:[font-size:7px] [&_.alert-rules-footer_b]:[font-weight:500] [&_.alert-rules-footer_b]:[white-space:nowrap]",
  // .alert-rule-list
  "[&_.alert-rule-list]:[padding:4px_0]",
  // .alert-rule
  "[&_.alert-rule]:[border-bottom:1px_solid_#1b1b24] [&_.alert-rule]:[contain:layout]",
  // .alert-rule:last-child
  "[&_.alert-rule:last-child]:[border-bottom:0]",
  // .alert-rule-row
  "[&_.alert-rule-row]:[min-height:43px] [&_.alert-rule-row]:[padding:6px_10px] [&_.alert-rule-row]:[display:flex] [&_.alert-rule-row]:[align-items:center] [&_.alert-rule-row]:[gap:8px]",
  // .alert-rule-icon
  "[&_.alert-rule-icon]:[width:22px] [&_.alert-rule-icon]:[height:22px] [&_.alert-rule-icon]:[display:grid] [&_.alert-rule-icon]:[place-items:center] [&_.alert-rule-icon]:[flex:0_0_auto] [&_.alert-rule-icon]:[color:#666676] [&_.alert-rule-icon]:[border:1px_solid_#2a2a35] [&_.alert-rule-icon]:[border-radius:5px] [&_.alert-rule-icon]:[background:#111119]",
  // .alert-rule.enabled .alert-rule-icon
  "[&_.alert-rule.enabled_.alert-rule-icon]:[color:#ff466d] [&_.alert-rule.enabled_.alert-rule-icon]:[border-color:rgba(255,_70,_109,_.3)] [&_.alert-rule.enabled_.alert-rule-icon]:[background:rgba(255,_70,_109,_.08)]",
  // .alert-rule-summary
  "[&_.alert-rule-summary]:[min-width:0] [&_.alert-rule-summary]:[flex:1] [&_.alert-rule-summary]:[padding:0] [&_.alert-rule-summary]:[display:flex] [&_.alert-rule-summary]:[flex-direction:column] [&_.alert-rule-summary]:[align-items:flex-start] [&_.alert-rule-summary]:[gap:3px] [&_.alert-rule-summary]:[border:0] [&_.alert-rule-summary]:[color:#aaaaba] [&_.alert-rule-summary]:[background:transparent] [&_.alert-rule-summary]:[text-align:left] [&_.alert-rule-summary]:[cursor:pointer]",
  // .alert-rule-summary strong
  "[&_.alert-rule-summary_strong]:[overflow:hidden] [&_.alert-rule-summary_strong]:[max-width:100%] [&_.alert-rule-summary_strong]:[color:#d4d4de] [&_.alert-rule-summary_strong]:[font-size:9px] [&_.alert-rule-summary_strong]:[font-weight:500] [&_.alert-rule-summary_strong]:[text-overflow:ellipsis] [&_.alert-rule-summary_strong]:[white-space:nowrap]",
  // .alert-rule-summary span
  "[&_.alert-rule-summary_span]:[color:#777789] [&_.alert-rule-summary_span]:[font:8px_'JetBrains_Mono',_monospace]",
  // .alert-rule-toggle
  "[&_.alert-rule-toggle]:[width:27px] [&_.alert-rule-toggle]:[height:15px] [&_.alert-rule-toggle]:[padding:2px] [&_.alert-rule-toggle]:[flex:0_0_auto] [&_.alert-rule-toggle]:[border:0] [&_.alert-rule-toggle]:[border-radius:20px] [&_.alert-rule-toggle]:[background:#34343f] [&_.alert-rule-toggle]:[cursor:pointer]",
  // .alert-rule-toggle i
  "[&_.alert-rule-toggle_i]:[width:11px] [&_.alert-rule-toggle_i]:[height:11px] [&_.alert-rule-toggle_i]:[display:block] [&_.alert-rule-toggle_i]:[border-radius:50%] [&_.alert-rule-toggle_i]:[background:#777785] [&_.alert-rule-toggle_i]:[transition:.2s_ease]",
  // .alert-rule-toggle.active
  "[&_.alert-rule-toggle.active]:[background:rgba(255,_70,_109,_.2)]",
  // .alert-rule-toggle.active i
  "[&_.alert-rule-toggle.active_i]:[transform:translateX(12px)] [&_.alert-rule-toggle.active_i]:[background:#ff466d] [&_.alert-rule-toggle.active_i]:[box-shadow:0_0_8px_rgba(255,_70,_109,_.7)]",
  // .alert-rule-expand
  "[&_.alert-rule-expand]:[padding:3px] [&_.alert-rule-expand]:[display:grid] [&_.alert-rule-expand]:[place-items:center] [&_.alert-rule-expand]:[border:0] [&_.alert-rule-expand]:[color:#666676] [&_.alert-rule-expand]:[background:transparent] [&_.alert-rule-expand]:[cursor:pointer] [&_.alert-rule-expand]:[transition:transform_.2s_ease]",
  // .alert-rule-expand[aria-expanded='true']
  "[&_.alert-rule-expand[aria-expanded='true']]:[transform:rotate(180deg)]",
  // .alert-rule p
  "[&_.alert-rule_p]:[margin:0] [&_.alert-rule_p]:[padding:0_42px_10px] [&_.alert-rule_p]:[color:#696979] [&_.alert-rule_p]:[font-size:8px] [&_.alert-rule_p]:[line-height:1.5]",
  // .alert-rules-footer
  "[&_.alert-rules-footer]:[padding:9px_12px] [&_.alert-rules-footer]:[display:flex] [&_.alert-rules-footer]:[justify-content:space-between] [&_.alert-rules-footer]:[gap:8px] [&_.alert-rules-footer]:[border-top:1px_solid_#22222c] [&_.alert-rules-footer]:[color:#555565] [&_.alert-rules-footer]:[font:8px_'JetBrains_Mono',_monospace]",
  // (max-width: 800px) / .alert-rule-summary strong
  "[@container(max-width:_800px)]:[&_.alert-rule-summary_strong]:[white-space:normal]",
  // .dashboard > .panel
  "[&_.dashboard_>_.panel]:[min-width:0] [&_.dashboard_>_.panel]:[min-height:0]",
  // .dashboard > .left-stack
  "[&_.dashboard_>_.left-stack]:[min-width:0] [&_.dashboard_>_.left-stack]:[min-height:0]",
  // .agent-panel
  "[&_.agent-panel]:[height:100%] [&_.agent-panel]:[display:flex] [&_.agent-panel]:[flex-direction:column]",
  // .agent-panel .table-wrap
  "[&_.agent-panel_.table-wrap]:[flex:1_1_auto] [&_.agent-panel_.table-wrap]:[min-height:0]",
  // .feed-panel .feed-list
  "[&_.feed-panel_.feed-list]:[flex:1_1_auto] [&_.feed-panel_.feed-list]:[min-height:0] [&_.feed-panel_.feed-list]:[overflow-y:auto] [&_.feed-panel_.feed-list]:[scrollbar-color:#49356e_#111119] [&_.feed-panel_.feed-list]:[contain:layout]",
  // .map-panel .globe-stage
  "[&_.map-panel_.globe-stage]:[flex:1_1_auto] [&_.map-panel_.globe-stage]:[min-height:632px] [&_.map-panel_.globe-stage]:[height:auto]",
  // .map-panel .conductor-chat
  "[&_.map-panel_.conductor-chat]:[flex:0_0_auto]",
  // .mission-timeline-panel .timeline-track
  "[&_.mission-timeline-panel_.timeline-track]:[flex:1_1_auto]",
  // (min-width: 801px) / .mission-timeline-panel
  "[@container(min-width:_801px)]:[&_.mission-timeline-panel]:[display:flex] [@container(min-width:_801px)]:[&_.mission-timeline-panel]:[flex-direction:column]",
  // (min-width: 801px) / .mission-timeline-panel .timeline-track
  "[@container(min-width:_801px)]:[&_.mission-timeline-panel_.timeline-track]:[min-height:0]",
  // (max-width: 1200px) and (min-width: 801px) / .dashboard
  "[@container(max-width:_1200px)_and_(min-width:_801px)]:[&_.dashboard]:[min-height:auto] [@container(max-width:_1200px)_and_(min-width:_801px)]:[&_.dashboard]:[grid-template-rows:auto_auto_auto_auto]",
  // (max-width: 1200px) and (min-width: 801px) / .agent-panel
  "[@container(max-width:_1200px)_and_(min-width:_801px)]:[&_.agent-panel]:[height:auto]",
  // (max-width: 1200px) and (min-width: 801px) / .feed-panel
  "[@container(max-width:_1200px)_and_(min-width:_801px)]:[&_.feed-panel]:[height:auto]",
  // (max-width: 1200px) and (min-width: 801px) / .map-panel
  "[@container(max-width:_1200px)_and_(min-width:_801px)]:[&_.map-panel]:[height:auto]",
  // (max-width: 1200px) and (min-width: 801px) / .mission-timeline-panel
  "[@container(max-width:_1200px)_and_(min-width:_801px)]:[&_.mission-timeline-panel]:[height:auto]",
  // (max-width: 1200px) and (min-width: 801px) / .map-panel .globe-stage
  "[@container(max-width:_1200px)_and_(min-width:_801px)]:[&_.map-panel_.globe-stage]:[flex:none] [@container(max-width:_1200px)_and_(min-width:_801px)]:[&_.map-panel_.globe-stage]:[height:632px]",
  // (max-width: 800px) / .agent-panel
  "[@container(max-width:_800px)]:[&_.agent-panel]:[height:auto]",
  // (max-width: 800px) / .feed-panel
  "[@container(max-width:_800px)]:[&_.feed-panel]:[height:auto]",
  // (max-width: 800px) / .map-panel
  "[@container(max-width:_800px)]:[&_.map-panel]:[height:auto]",
  // (max-width: 800px) / .mission-timeline-panel
  "[@container(max-width:_800px)]:[&_.mission-timeline-panel]:[height:auto]",
  // (max-width: 800px) / .feed-panel .feed-list
  "[@container(max-width:_800px)]:[&_.feed-panel_.feed-list]:[flex:none] [@container(max-width:_800px)]:[&_.feed-panel_.feed-list]:[max-height:520px] [@container(max-width:_800px)]:[&_.feed-panel_.feed-list]:[overflow-y:auto]",
  // (max-width: 800px) / .map-panel .globe-stage
  "[@container(max-width:_800px)]:[&_.map-panel_.globe-stage]:[flex:none] [@container(max-width:_800px)]:[&_.map-panel_.globe-stage]:[height:480px] [@container(max-width:_800px)]:[&_.map-panel_.globe-stage]:[min-height:480px]",
  // .empty-state
  "[&_.empty-state]:[min-height:150px] [&_.empty-state]:[display:grid] [&_.empty-state]:[place-items:center] [&_.empty-state]:[padding:24px] [&_.empty-state]:[color:#666676] [&_.empty-state]:[font:9px_'JetBrains_Mono',_monospace] [&_.empty-state]:[letter-spacing:.08em] [&_.empty-state]:[text-align:center]",
  // .chart-zero-state
  "[&_.chart-zero-state]:[position:relative]",
  // .chart-zero-state > span
  "[&_.chart-zero-state_>_span]:[position:absolute] [&_.chart-zero-state_>_span]:[inset:0] [&_.chart-zero-state_>_span]:[display:grid] [&_.chart-zero-state_>_span]:[place-items:center] [&_.chart-zero-state_>_span]:[color:#666676] [&_.chart-zero-state_>_span]:[font:9px_'JetBrains_Mono',_monospace] [&_.chart-zero-state_>_span]:[pointer-events:none]",
  // .map-empty-state
  "[&_.map-empty-state]:[position:absolute] [&_.map-empty-state]:[inset:0] [&_.map-empty-state]:[z-index:1] [&_.map-empty-state]:[display:grid] [&_.map-empty-state]:[place-items:center] [&_.map-empty-state]:[color:#666676] [&_.map-empty-state]:[background:rgba(8,_8,_13,_.26)] [&_.map-empty-state]:[font:9px_'JetBrains_Mono',_monospace] [&_.map-empty-state]:[pointer-events:none]",
  // .timeline-empty-state
  "[&_.timeline-empty-state]:[min-height:120px]",
  // .connection-loading
  "",
  // button:disabled
  "[&_button:disabled]:[cursor:not-allowed] [&_button:disabled]:[opacity:.55]",
  // input:disabled
  "[&_input:disabled]:[cursor:not-allowed] [&_input:disabled]:[opacity:.55]",
  "font-sans antialiased [&_.mission-meta.mission-attributes]:[margin:8px_0_0] [&_.mission-meta.mission-attributes]:[padding:8px_0_0] [&_.mission-meta.mission-attributes]:[grid-template-columns:repeat(3,1fr)] [&_.mission-meta.mission-attributes]:[border-top:1px_solid_#20202a] [&_.mission-meta.mission-attributes]:[border-bottom:0] [&_.mission-meta_.mission-attribute]:[padding:0_10px] [&_.mission-meta.mission-attributes_span]:inline [&_.mission-meta.mission-attributes_span]:m-0 [&_.mission-meta.mission-attributes_b]:inline [&_.mission-meta.mission-attributes_b]:text-[#686878] [&_.mission-meta.mission-attributes_b]:text-[9px] [&_.mission-meta.mission-attributes_b]:font-normal",
  // Keep the archive's globe overlays visible within the host app and expanded view.
  "[&_.map-panel_.globe-legend]:absolute [&_.map-panel_.globe-legend]:bottom-[88px] [&_.map-panel_.globe-legend]:left-3.5 [&_.map-panel_.globe-legend]:z-[5] [&_.map-panel_.globe-legend]:max-w-[calc(100%-28px)] [&_.map-panel_.globe-status]:top-[52px] [&_.map-panel_.globe-status]:left-3.5 [&_.map-panel_.globe-status]:right-auto [&_.map-panel_.map-empty-state]:z-[5] [&_.map-panel.map-panel-expanded_.globe-stage]:h-dvh [&_.map-panel.map-panel-expanded_.globe-stage]:min-h-dvh [&_.map-panel.map-panel-expanded_.source-filter-controls]:top-[68px] [&_.map-panel.map-panel-expanded_.globe-status]:top-[106px]",
].join(" ");
