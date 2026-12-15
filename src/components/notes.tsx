"use client";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useState, useEffect } from "react";
import { request } from "@/lib/http";
export function Notes({ clientNumber }: { clientNumber: string }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const editor = useEditor({
    extensions: [StarterKit],
    immediatelyRender: false,
    content: "",
    editorProps: {
      attributes: {
        "aria-label": "Private clinical notes",
        role: "textbox",
        "aria-multiline": "true",
      },
    },
  });
  useEffect(() => {
    editor?.commands.clearContent();
    setMessage("");
  }, [clientNumber, editor]);
  async function act(load: boolean) {
    if (!clientNumber.trim() || !editor) return;
    setBusy(true);
    setMessage("");
    try {
      if (load) {
        const data = await request<{ content_html: string }>(
          `/api/notes?client_number=${encodeURIComponent(clientNumber)}`,
        );
        editor.commands.setContent(data.content_html);
        setMessage(
          data.content_html
            ? "Previous notes loaded."
            : "No previous notes for this client.",
        );
      } else {
        await request("/api/notes", {
          client_number: clientNumber,
          content_html: editor.getHTML(),
        });
        setMessage("Notes saved.");
      }
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="notes">
      <div className="section-line">
        <h3>Clinical notes</h3>
        <span className="pill">Private</span>
      </div>
      <div className="editor-toolbar">
        <button
          className="tool"
          type="button"
          aria-label="Bold"
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          <b>B</b>
        </button>
        <button
          className="tool"
          type="button"
          aria-label="Italic"
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          <i>I</i>
        </button>
        <button
          className="tool"
          type="button"
          aria-label="Bullet list"
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          ☷
        </button>
        <button
          className="tool"
          type="button"
          aria-label="Undo"
          onClick={() => editor?.chain().focus().undo().run()}
        >
          ↶
        </button>
      </div>
      <EditorContent editor={editor} />
      <div className="row">
        <button
          type="button"
          className="secondary small"
          disabled={busy || !clientNumber.trim()}
          onClick={() => act(true)}
        >
          Load previous
        </button>
        <button
          type="button"
          className="small"
          disabled={busy || !clientNumber.trim()}
          onClick={() => act(false)}
        >
          Save notes
        </button>
      </div>
      <p className="muted tiny" role="status">
        {message ||
          "Visible only to you. Save before leaving this page or changing client number."}
      </p>
    </div>
  );
}
