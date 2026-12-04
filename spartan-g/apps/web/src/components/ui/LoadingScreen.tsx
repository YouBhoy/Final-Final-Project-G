import './LoadingScreen.css';

export function LoadingScreen() {
  return (
    <div
      className="web-loading-screen"
      role="status"
      aria-live="polite"
      aria-busy="true"
      style={{
        display: 'flex',
        minHeight: '100vh',
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
        gap: 16,
        background: 'var(--surface-page, #faf7f5)',
        color: 'var(--text-secondary, #595253)',
        fontSize: '0.875rem',
      }}
    >
      <svg
        className="web-loading-spinner"
        width="40"
        height="40"
        viewBox="0 0 40 40"
        aria-hidden="true"
        style={{ width: 40, height: 40, flex: '0 0 40px' }}
      >
        <circle
          cx="20"
          cy="20"
          r="16"
          fill="none"
          stroke="var(--brand-crimson, #7a0c16)"
          strokeWidth="4"
          strokeDasharray="72 28"
        />
      </svg>
      <span>Loading SPARTAN-G...</span>
    </div>
  );
}
