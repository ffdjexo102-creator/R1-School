import json
from pathlib import Path

plan = json.loads(Path("graphify-out/.graphify_plan.json").read_text(encoding="utf-8"))
root = plan["root"]
chunks = plan["chunks"]
total = len(chunks)

spec_text = None
# the extraction prompt lives inside the skill reference; reproduce it verbatim
# from the skill file and substitute placeholders.
spec = Path(r"C:\Users\youssouf\.config\opencode\skills\graphify\references\extraction-spec.md").read_text(encoding="utf-8")
start = spec.index("```") + 3
end = spec.index("```", start)
spec_text = spec[start:end].strip()

TEMPLATE_BASE = spec_text

for i, c in enumerate(chunks, 1):
    num = i
    files = c["files"] if "files" in c else [c["file"]]
    if c["kind"] == "range":
        file_list = files
    else:
        file_list = list(files)
    listing = "\n".join(file_list)
    body = TEMPLATE_BASE
    body = body.replace("Files (chunk CHUNK_NUM of TOTAL_CHUNKS):", f"Files (chunk {num} of {total}):")
    body = body.replace("FILE_LIST\n", listing + "\n", 1)
    body = body.replace("FILE_LIST path verbatim", "<FILE_LIST path verbatim>")
    chunk_path = str(Path(f"graphify-out/.graphify_chunk_{num:03d}.json").resolve())
    body = body.replace("CHUNK_PATH", chunk_path)

    if c["kind"] == "range":
        instr = (
            f"\nRANGE OVERRIDE for this chunk: you are assigned ONLY lines {c['offset']}-"
            f"{c['offset'] + c['limit'] - 1} of the file above (file has {c['total_lines']} lines total; "
            f"this is part {c['part']} of its line-range split). Read with the Read tool using offset="
            f"{c['offset']}, limit={c['limit']} until you have seen every line of your assigned range - "
            f"not the whole file, and NOT beyond your range. Extract only from the assigned lines. "
            f"In the coverage object report ONLY for the assigned range: "
            f"the LAST line number you read (e.g. if you covered {c['offset']}..{c['offset'] + c['limit'] - 1} "
            f"report {c['offset'] + c['limit'] - 1}).\n\n"
        )
        anchor = "Report the coverage you actually achieved"
        body = body.replace(anchor, instr + anchor, 1)

    if c["kind"] == "imgs":
        note = (
            "\nIMAGE NOTE: every file in your list is an image. Read each one with the Read tool "
            "(it renders images visually) and extract per the Image files rules above. Do NOT skip "
            "any image in the list.\n\n"
        )
        body = body.replace("Image files: use vision to understand", note + "Image files: use vision to understand", 1)

    # dispatch wrapper note
    body = (
        "Execute the extraction prompt below EXACTLY. It ends with an instruction to write a JSON "
        "chunk file to a fixed absolute path with the Write tool - do that; also reply with just "
        "'OK chunk {num}' and nothing else after writing.\n\n---\n\n".format(num=num) + body
    )
    Path(f"graphify-out/.graphify_prompt_{num:03d}.txt").write_text(body, encoding="utf-8")

print("wrote", total, "prompt files")
