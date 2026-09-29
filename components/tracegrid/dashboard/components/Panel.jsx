import React from 'react';
function Panel({
  title,
  eyebrow,
  action,
  className = '',
  children
}) {
  return <section className={`panel ${className}`}>
      {(title || eyebrow || action) && <header className="panel-header">
          <div>
            {eyebrow && <span className="eyebrow">{eyebrow}</span>}
            {title && <h2>{title}</h2>}
          </div>
          {action}
        </header>}
      {children}
    </section>;
}
export default Panel;
