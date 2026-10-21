import * as icons from './icons';

export default function SafeIcon({ icon, name, className = '', ...props }) {
  const Icon = icon || icons[`Fi${name}`] || icons.FiAlertTriangle;
  return <Icon size="1em" className={`inline-block shrink-0 ${className}`} {...props} />;
}
