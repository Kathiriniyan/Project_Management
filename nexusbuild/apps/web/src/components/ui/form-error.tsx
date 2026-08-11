export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="mb-4 rounded-lg border border-status-rejected/30 bg-status-rejected/10 px-3.5 py-2.5 text-sm text-status-rejected">
      {message}
    </div>
  );
}

export function FormNotice({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <div role="status" className="mb-4 rounded-lg border border-status-approved/30 bg-status-approved/10 px-3.5 py-2.5 text-sm text-status-approved">
      {message}
    </div>
  );
}
