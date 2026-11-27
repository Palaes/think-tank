AgoraUtil:
- Route-facing chat operations
- Settings and content wrappers
- Chat locking

ChatUtil:
- Global settings
- Chat folders
- Chat settings

ModelUtil:
- Models file
- Model variants and resolution

ArkUtil:
- Ark folders
- Ark settings

MemoryUtil:
- Per-ark memories
- Active, frozen and prompt layers

ContextUtil:
- Chat context storage
	- active
	- archived
- Transcript templates
- Text rendering

SettingsUtil:
- Location registry
- Single settings file handling

LibraryUtil:
- Collection folders
- Catalogue management

ParamsUtil:
- Builds CombinedParams
- Updates with Ark
- Resolves models

ProcessUtil:
- The main chat loop
- Actions invocations
- Workshop calls
- Context decisions

GenerateUtil:
- Prompt expansion
- Generations
- Context conversion

WorkshopUtil:
- Workshop role tables
- Settings merge
- Schedule collection and wakeups

ActionsUtil:
- Action scanning and execution
- Result conversion

AgoraStreamer:
- Stream markers and raw chunks
- Per-chat abort controller

ImageWorkshop:
- Image library and variants
- Description and actions

DocumentWorkshop:
- Document library
- Description and actions

WebWorkshop:
- Fetch and search actions

TODOWorkshop:
- Category files
- Todo actions and reminders

IdeaWorkshop:
- INBOX filing
- Idea entries, summaries and contemplation

DreamWorkshop:
- Dream generation from memories
