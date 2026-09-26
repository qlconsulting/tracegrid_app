import Image from 'next/image';

export const ReportLogo = () => (
  <div className="relative mb-6 flex justify-end">
    <Image
      src="/axiomforge-report-logo.jpg"
      alt="AxiomForge logo"
      width={80}
      height={80}
      unoptimized
      className="h-20 w-20 rounded object-contain"
    />
  </div>
);
