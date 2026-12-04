import { splitDescription } from "@/lib/quote-lines";

// A quote/bill line's title with its inclusions listed underneath, smaller and
// indented, the way dealership quotes break a package down.
export function LineDescription({ description }: { description: string }) {
  const { title, subs } = splitDescription(description);
  return (
    <>
      <div>{title}</div>
      {subs.length > 0 && (
        <ul className={`mt-1 grid grid-cols-1 gap-x-6 pl-3 text-xs leading-5 text-stone-500 ${subs.length > 4 ? "sm:grid-cols-2" : ""}`}>
          {subs.map((s, i) => (
            <li key={i} className="flex gap-1.5"><span aria-hidden="true">•</span><span>{s}</span></li>
          ))}
        </ul>
      )}
    </>
  );
}
