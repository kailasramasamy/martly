import { createFileRoute } from "@tanstack/react-router"
import { LINKS } from "~/lib/site"

/** One link for the app: Apple devices go to the App Store (iPads ask as a Mac), everything else to Google Play */
export const Route = createFileRoute("/app")({
  server: {
    handlers: {
      GET: ({ request }) => {
        const ios = /iPhone|iPad|iPod|Macintosh/.test(request.headers.get("user-agent") ?? "")
        return Response.redirect(ios ? LINKS.appStore : LINKS.playStore, 302)
      },
    },
  },
})
