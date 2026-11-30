import { notFound } from "next/navigation";

/**
 * Any address under a language that is not a page. Without this Next serves its
 * own not-found without the layout's language, theme or direction.
 */
export default function Missing(): never {
  notFound();
}
