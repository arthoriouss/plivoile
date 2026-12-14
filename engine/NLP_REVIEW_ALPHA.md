# NLP review alpha panel

A development-only French panel invokes the debug hybrid host command with
one fixed synthetic sample. The UI validates the returned UTF-16 ranges,
groups exact duplicates by source, retains overlapping candidates and
allows local review selections. It cannot export, persist or process
client files. No rules-only fallback is presented if the command fails.

Runtime integration requires the debug host PR and a configured local
interpreter/model. Without that native command, this branch reports an
unavailable engine; its pure response-validation tests remain independent.
The current production review flow is unchanged. Manual native UI testing
with the actual models remains outstanding.
