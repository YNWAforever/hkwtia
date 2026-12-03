import {notFound} from "next/navigation";

// Match unknown URLs inside the locale and public layouts so the 404 has navigation.
export default function UnmatchedPublicPage(): never {
  notFound();
}
