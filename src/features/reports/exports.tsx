import { Button } from "../../ui/actions";

export function Exports({ label }: { label: string; source: unknown }) {
  return <>
    <Button disabled>{label}</Button>
    <Button variant="secondary" disabled>Share</Button>
  </>;
}
