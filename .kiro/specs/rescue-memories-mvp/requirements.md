# Requirements Document

## Introduction

Rescue Memories is a private digital family memory preservation experience. A user keeps a private digital altar, dedicates memorial niches to loved ones, uploads old photographs, and recovers the stories behind them. AI acts as a memory archivist. It describes only what is visible in a photograph and asks contextual questions. The family reviews, edits, rejects, or confirms every AI suggestion, and only family-confirmed content becomes a preserved memory. A candle on each memorial reflects the real state of memory preservation.

This document defines the MVP for a hackathon timeframe. It follows the product, technical, and design steering files as authoritative. The MVP follows the user journey: enter, create altar, create memorial, upload photograph, store original, analyze, review suggestions, add family context, confirm, and see the candle reflect the state.

### Scope

In scope: authentication, one private altar per user, memorials, photograph upload to private storage, AI photo analysis, AI memory suggestions and contextual questions, review and confirmation, provenance, candle states, privacy and deletion, and responsive accessible UX.

Out of scope for this MVP: audio upload and Amazon Transcribe transcription (listed in product steering but excluded from this MVP scope by request), social features, public or shareable memorials, subscriptions or payments, multi-user family collaboration and invitations, AI-enhanced or restored image output, voice features, and any simulation of deceased people.

### Assumptions

- Each user owns one altar in the MVP. The altar may hold many memorials.
- A memorial may hold many photographs and many memories.
- The candle state of a memorial is derived from stored memory data and is never set manually.
- Candle precedence: Pale Flame if any AI suggestion awaits review or analysis is in progress; otherwise Golden Flame if at least one memory is family-confirmed; otherwise Unlit.
- Supported photograph formats are JPEG, PNG, and WebP, with a maximum size of 10 MB.

### Dependencies

- Amazon S3 (private bucket) for original photographs.
- Amazon Bedrock with a vision-capable model for photo analysis.
- MySQL with Prisma for persistence and migrations.
- A background processing mechanism for analysis jobs, separate from interactive requests.
- Docker for development and deployment on a Linux VPS.

### Critical Risks

- AI may state speculation as fact or name people in photographs. Mitigation: constrained prompts, structured output validation, mandatory provenance labels, and review gating.
- Insecure direct object references could expose private memories. Mitigation: server-side ownership checks on every operation, covered by tests.
- Malicious or oversized uploads. Mitigation: server-side validation of type, size, and content.
- Bedrock latency or failure could break the demo. Mitigation: asynchronous jobs with visible status, retry, and a clear failure state.
- Incomplete deletion could leave orphaned media. Mitigation: a defined deletion workflow with verification tests.
- Scope creep in a short timeframe. Mitigation: the priority order below and the explicit out-of-scope list.

### Priority Order

1. Digital altar. 2. Memorial experience. 3. Photo upload and recovery workflow. 4. AI photo analysis. 5. Family review and confirmation. 6. Visual distinction between AI suggestions and confirmed memories. 7. Candle states. 8. Privacy and secure access.

## Glossary

- **Rescue_Memories_App**: The Next.js web application, including its user interface and server-side logic.
- **User**: An authenticated person who owns an altar.
- **Auth_Service**: The server-side module that registers, authenticates, and manages sessions for Users.
- **Altar**: The private collection owned by one User that contains Memorials.
- **Altar_Service**: The server-side module that creates, reads, updates, and deletes Altars.
- **Memorial**: A niche within an Altar dedicated to one loved one, with a name, optional birth and death dates, and an optional portrait.
- **Memorial_Service**: The server-side module that manages Memorials.
- **Photograph**: An original image file uploaded by the User to a Memorial.
- **Original_Media**: The unmodified Photograph file as uploaded, stored in the Media_Store.
- **Media_Store**: The private Amazon S3 bucket holding Original_Media.
- **Media_Service**: The server-side module that validates uploads and issues signed URLs.
- **Signed_URL**: A time-limited URL authorizing one upload or download of an object in the Media_Store.
- **Processing_Job**: A background record tracking one AI analysis of one Photograph, with status Pending, Processing, Completed, or Failed.
- **Job_Runner**: The background mechanism that executes Processing_Jobs outside interactive requests.
- **AI_Service**: The server-side module that calls Amazon Bedrock and returns validated structured results.
- **Photo_Description**: AI-generated text describing only the visible content of a Photograph.
- **Memory_Suggestion**: An AI-generated proposed memory detail derived from a Photograph, such as a possible story theme or visible setting.
- **Contextual_Question**: An AI-generated question asking the User for information that is not visible in a Photograph.
- **Memory**: A record attached to a Memorial and optionally a Photograph, with content, Provenance, and a Review_Status.
- **Provenance**: The recorded origin of Memory content, with one of four values: AI_Generated, Family_Provided, Family_Edited, or Family_Confirmed.
- **Review_Status**: The state of a Memory or Memory_Suggestion, one of Pending_Review, Rejected, or Confirmed.
- **Memory_Service**: The server-side module that manages Memories, Provenance, and Review_Status.
- **Candle_State**: The derived state of a Memorial, one of Unlit, Pale_Flame, or Golden_Flame.
- **Candle_Calculator**: The pure function that derives Candle_State from stored Memory and Processing_Job data.
- **Deletion_Service**: The server-side module that permanently removes Altars, Memorials, Memories, and Original_Media.
- **Processing_State_Label**: A user-visible label for the stage of a Photograph, one of Uploading, Waiting for recovery, Recovering memory, Memory recovered, Awaiting family review, Confirmed, or Failed.

## Requirements

### Requirement 1: Application Foundation and Navigation

**User Story:** As a User, I want a calm, clear application shell, so that I always know where I am and how to add a memory.

#### Acceptance Criteria

1. WHEN the landing page loads, THE Rescue_Memories_App SHALL display the product name "Rescue Memories" and the tagline "Light a Candle. Keep Their Stories Alive." as visible text on the page.
2. WHEN an unauthenticated visitor opens the landing page, THE Rescue_Memories_App SHALL display one action labeled to sign up and one action labeled to sign in, both visible without scrolling at viewport widths from 320 px to 1920 px.
3. WHEN an authenticated User opens any screen, THE Rescue_Memories_App SHALL display the current Altar name, and a control that returns to the previous level.
4. WHILE a Memorial is open, THE Rescue_Memories_App SHALL display the current Memorial name on every authenticated screen, in addition to the Altar name.
5. WHEN a User activates the control that returns to the previous level, THE Rescue_Memories_App SHALL navigate to the parent level (Memorial to Altar) within 1 second, and WHILE the Altar is the top level, THE Rescue_Memories_App SHALL hide or disable that control.
6. WHILE a Memorial is open, THE Rescue_Memories_App SHALL display a control to add a Photograph, visible without scrolling at viewport widths from 320 px to 1920 px.
7. THE Rescue_Memories_App SHALL display between 1 and 4 primary navigation items on every screen.
8. IF a User requests a route that does not exist, THEN THE Rescue_Memories_App SHALL display a not-found page containing a message that the page could not be found, and a link that navigates to the Altar, and SHALL NOT display any stack trace or technical error detail.
9. THE Rescue_Memories_App SHALL apply the color palette, typography pairing, and spacing values defined in the design steering file to every screen, with no screen using a color, font family, or spacing value absent from that file.

### Requirement 2: Authentication and Session Management

**User Story:** As a User, I want to sign up and sign in securely, so that my memories stay private.

#### Acceptance Criteria

1. WHEN a visitor submits a valid email address (maximum 254 characters, containing one "@" with non-empty local and domain parts) and a password of 12 to 128 characters, THE Auth_Service SHALL create a User account and start an authenticated session within 2 seconds.
2. THE Auth_Service SHALL store passwords only as salted hashes produced by a password hashing algorithm designed for password storage, and SHALL NOT store or return the plaintext password.
3. WHEN a User submits valid credentials, THE Auth_Service SHALL start an authenticated session using a server-managed HTTP-only cookie that expires after 7 days.
4. IF a visitor submits invalid credentials, THEN THE Auth_Service SHALL start no session and return an error message that is identical for an unregistered email address and for a wrong password and does not reveal whether the email address is registered.
5. IF a visitor submits an email address that already has an account during sign-up, THEN THE Auth_Service SHALL create no account, leave the existing account unchanged, and return an error message asking the visitor to sign in.
6. WHEN a User selects sign out, THE Auth_Service SHALL invalidate the session on the server and clear the session cookie, so that any later request using that session is treated as unauthenticated.
7. WHEN an unauthenticated request targets a protected page, THE Rescue_Memories_App SHALL redirect the request to the sign-in page without rendering any protected content.
8. WHEN an unauthenticated request targets a protected API endpoint, THE Rescue_Memories_App SHALL return an HTTP 401 response without returning any protected data.
9. IF a client address submits more than 10 sign-in attempts within a 15-minute window, THEN THE Rescue_Memories_App SHALL reject each further attempt in that window with an HTTP 429 response and SHALL NOT evaluate the submitted credentials.
10. WHEN a request is received from an authenticated session, THE Rescue_Memories_App SHALL derive the acting User identity solely from the server-side session and SHALL ignore any User identifier supplied by the client.
11. IF a visitor submits a sign-up with an invalid email address or a password shorter than 12 or longer than 128 characters, THEN THE Auth_Service SHALL create no account and return an error message identifying which field is invalid.

### Requirement 3: Private Altar Creation and Management

**User Story:** As a User, I want a private digital altar, so that I have a dignified place for my loved ones.

#### Acceptance Criteria

1. WHEN a User with no Altar signs in, THE Rescue_Memories_App SHALL prompt the User to create an Altar with a name of 1 to 80 characters.
2. WHEN a User with no Altar submits a valid Altar name (1 to 80 characters, containing at least one non-whitespace character), THE Altar_Service SHALL create exactly one Altar owned by that User and THE Rescue_Memories_App SHALL display the new Altar within 2 seconds.
3. WHEN a User requests the Altar, THE Rescue_Memories_App SHALL display each Memorial as a niche showing portrait (or a placeholder image if the Memorial has no portrait), name, dates when available, Candle_State, and a control to enter the Memorial, and SHALL complete the display within 2 seconds for an Altar with up to 500 Memorials.
4. THE Rescue_Memories_App SHALL display the Altar as a visual sanctuary of niches and SHALL NOT display statistics panels, charts, or metric cards.
5. WHEN a User renames the Altar with a valid name (1 to 80 characters, containing at least one non-whitespace character), THE Altar_Service SHALL persist the new name and THE Rescue_Memories_App SHALL display it on every subsequent page load.
6. WHILE an Altar has no Memorials, THE Rescue_Memories_App SHALL display an empty state with warm contextual language and a control to create the first Memorial.
7. IF a User requests an Altar that is owned by a different User or does not exist, THEN THE Altar_Service SHALL return an identical HTTP 404 response in both cases, without revealing whether the Altar exists.
8. THE Altar_Service SHALL set every new Altar as private and SHALL provide no mechanism to make an Altar public.
9. IF a User submits an Altar name for creation or renaming that is empty, whitespace-only, or longer than 80 characters, THEN THE Altar_Service SHALL reject the submission, SHALL leave the existing Altar data unchanged (or create no Altar), and THE Rescue_Memories_App SHALL display an error indicating the 1 to 80 character requirement while retaining the text the User entered.
10. IF a User who already owns an Altar submits a request to create another Altar, THEN THE Altar_Service SHALL reject the request, SHALL create no additional Altar, and THE Rescue_Memories_App SHALL display an error indicating that the User already has an Altar.

### Requirement 4: Memorial Creation and Editing

**User Story:** As a User, I want to create a memorial for a loved one, so that their stories have a dedicated place.

#### Acceptance Criteria

1. WHEN a User submits a Memorial with a name of 1 to 100 characters, THE Memorial_Service SHALL create the Memorial inside the User's Altar and display the new Memorial on the Altar within 2 seconds.
2. IF a User submits a Memorial with an empty name, a name consisting only of whitespace, or a name longer than 100 characters, THEN THE Memorial_Service SHALL reject the submission, indicate the name field and the allowed length of 1 to 100 characters in a validation message, and create no Memorial.
3. WHERE a birth date or death date is provided, THE Memorial_Service SHALL store the date and display it on the niche.
4. IF a death date is earlier than the birth date, THEN THE Memorial_Service SHALL reject the submission, indicate in a validation message that the death date must not be earlier than the birth date, and leave stored data unchanged.
5. IF a birth date or death date is later than the current date, THEN THE Memorial_Service SHALL reject the submission, indicate in a validation message which date field is in the future, and leave stored data unchanged.
6. WHEN a User edits the name or dates of a Memorial and the values pass the validation in criteria 2, 4, and 5, THE Memorial_Service SHALL persist the changes and display the updated values on the niche and in the Memorial page header within 2 seconds.
7. WHEN a User selects a Photograph belonging to the same Memorial as the Memorial portrait, THE Memorial_Service SHALL display that Photograph as the portrait on the niche and in the Memorial page header.
8. WHILE a Memorial has no portrait, THE Rescue_Memories_App SHALL display a placeholder image in the portrait position on the niche and in the Memorial page header.
9. WHILE a Memorial has no Photographs, THE Rescue_Memories_App SHALL display an empty state with a control to upload the first Photograph.
10. IF a User requests a Memorial in an Altar owned by a different User, THEN THE Memorial_Service SHALL return an HTTP 404 response and disclose no Memorial data.
11. WHEN a User deletes a Memorial after confirming the action, THE Deletion_Service SHALL remove the Memorial, its Memories, its Processing_Jobs, and its Original_Media, and remove the Memorial from the Altar.
12. IF the deletion in criterion 11 fails before completing, THEN THE Deletion_Service SHALL display an error message indicating the deletion failed and SHALL retain the Memorial and its associated data unchanged.

### Requirement 5: Photograph Upload and Private Media Storage

**User Story:** As a User, I want to upload an old photograph safely, so that the original is preserved exactly as I provided it.

#### Acceptance Criteria

1. WHEN a User selects a Photograph for a Memorial the User owns, THE Media_Service SHALL issue a Signed_URL for upload that expires 300 seconds or less after issuance.
2. IF a User selects a Photograph for a Memorial the User does not own, THEN THE Media_Service SHALL refuse to issue a Signed_URL and SHALL show the User an error message indicating the Memorial is not accessible.
3. THE Media_Service SHALL accept only files with the JPEG, PNG, or WebP format and a size greater than 0 bytes and at most 10 MB (10,485,760 bytes).
4. WHEN an upload completes, THE Media_Service SHALL verify on the server the file size, the declared MIME type, the file extension, and the file signature (magic bytes), and SHALL mark the Photograph as Available only if all four checks pass and the four values agree on one accepted format.
5. IF an uploaded file fails any validation check, THEN THE Media_Service SHALL delete the stored object, set the upload status to Rejected, and show the User a message naming the failed check.
6. THE Media_Store SHALL deny all unauthenticated and public read and list requests for stored objects.
7. WHEN a User views a Photograph, THE Media_Service SHALL verify that the User owns the Memorial and, only if verified, SHALL issue a download Signed_URL that expires 900 seconds or less after issuance.
8. IF a User who does not own the Memorial requests to view a Photograph, THEN THE Media_Service SHALL refuse to issue a download Signed_URL and SHALL return an error indicating access is denied.
9. THE Media_Service SHALL store Original_Media byte-for-byte identical to the uploaded file and SHALL NOT overwrite or replace Original_Media with any processed or AI-generated image.
10. THE Media_Service SHALL set the upload status of each Photograph to exactly one of Uploading, Available, or Rejected.
11. WHILE a Photograph is uploading, THE Rescue_Memories_App SHALL display the Processing_State_Label "Uploading" and SHALL NOT display a progress percentage.
12. WHEN a Photograph becomes Available, THE Rescue_Memories_App SHALL create exactly one Processing_Job for the Photograph.
13. WHERE the User is on a mobile device, THE Rescue_Memories_App SHALL allow photograph selection from the device camera or the file library.
14. IF an upload is interrupted, THEN THE Rescue_Memories_App SHALL keep the Photograph's status as not Available, display an error message that uses respectful language and states the upload did not complete, and display a retry action.

### Requirement 6: AI Photo Analysis Processing

**User Story:** As a User, I want the photograph analyzed in the background, so that I can keep using the application while memory recovery runs.

#### Acceptance Criteria

1. WHEN a Processing_Job is created, THE Job_Runner SHALL execute the job outside the interactive request that created it, so that the creating request returns to the User within 2 seconds without waiting for the AI_Service result.
2. THE Rescue_Memories_App SHALL record for each Processing_Job a status (Pending, Processing, Completed, or Failed), a creation timestamp, a completion timestamp set when the status becomes Completed or Failed, an error message of at most 500 characters set when the status becomes Failed, and a retry count that starts at 0 and increases by 1 for each retry.
3. WHEN the Job_Runner starts a Processing_Job, THE Job_Runner SHALL set its status to Processing.
4. WHEN the AI_Service returns a validated result, THE Job_Runner SHALL store the Photo_Description, Memory_Suggestions, and Contextual_Questions and set the job status to Completed.
5. IF the AI_Service call fails or does not return a result within 60 seconds, THEN THE Job_Runner SHALL set the job status to Failed, record the error message, and store no partial results.
6. IF the AI_Service returns a result that fails validation, THEN THE Job_Runner SHALL set the job status to Failed, record an error message indicating the result was invalid, and store no partial results.
7. WHEN a Processing_Job becomes Failed and its retry count is below 3, THE Job_Runner SHALL retry the job automatically once, starting between 5 and 30 seconds after the failure, and increase the retry count by 1.
8. WHEN a User selects retry on a Failed Processing_Job, THE Rescue_Memories_App SHALL set the job to Pending, clear its error message, and re-run it, regardless of the job's retry count.
9. THE Job_Runner SHALL process each Processing_Job idempotently, so that running the same job twice creates the stored results of one run only.
10. WHILE a Processing_Job is Pending or Processing, THE Rescue_Memories_App SHALL display the Processing_State_Label "Waiting for recovery" or "Recovering memory" respectively, and SHALL NOT display a progress percentage.
11. WHEN a Processing_Job reaches Completed, THE Rescue_Memories_App SHALL update the displayed state within 5 seconds without requiring the User to reload the page.
12. IF a Processing_Job is Failed, THEN THE Rescue_Memories_App SHALL display the label "Failed", an explanation that contains no error codes, stack traces, or service names, and a retry control.
13. THE AI_Service SHALL keep Amazon Bedrock credentials on the server and SHALL NOT expose them to client code.
14. IF a request creates a Processing_Job for a Photograph that already has a Processing_Job with status Pending or Processing, THEN THE Rescue_Memories_App SHALL reject the request, indicate that a job is already in progress, and leave the existing job unchanged.

### Requirement 7: AI Photo Description and Memory Suggestions

**User Story:** As a User, I want the AI to describe what is visible and suggest possible memory details, so that I have a starting point for recalling the story.

#### Acceptance Criteria

1. WHEN analysis of a Photograph completes, THE AI_Service SHALL produce a Photo_Description of 1 to 1,500 characters that is limited to elements visible in the Photograph, covering clothing, setting, objects, number of people, and apparent photograph condition.
2. WHEN analysis of a Photograph completes, THE AI_Service SHALL produce 1 to 5 Memory_Suggestions, each of 1 to 300 characters, that identify a possible memory theme or detail and name the visible element that supports it.
3. WHEN the AI_Service receives a model response, THE AI_Service SHALL validate the response against a typed schema before storing any part of it.
4. IF the model response fails schema validation, THEN THE AI_Service SHALL mark the analysis as failed, SHALL NOT store any part of the response, and SHALL return an error indication to the User that the analysis failed.
5. THE AI_Service SHALL instruct the model not to name or identify any person, not to state a specific date, location, or relationship unless it is legible in the Photograph, and not to describe an event as having occurred.
6. WHEN the AI_Service produces an interpretation that is not directly observable in the Photograph, THE AI_Service SHALL phrase it with explicit uncertainty wording, such as "appears to" or "possibly".
7. WHEN the AI_Service stores a generated item, THE AI_Service SHALL set its Provenance to AI_Generated and its Review_Status to Pending_Review.
8. WHERE text is legible within a Photograph, THE AI_Service SHALL include that text in the Photo_Description and mark it as visible text.
9. IF the Photograph contains no discernible content, THEN THE AI_Service SHALL return a Photo_Description stating that little can be seen and SHALL return 1 to 3 Contextual_Questions.
10. THE AI_Service SHALL NOT produce dialogue, first-person speech attributed to a person in the Photograph, or imitation of any person.
11. WHEN the AI_Service sends a request to Amazon Bedrock, THE AI_Service SHALL exclude User email addresses and account identifiers from the request.
12. IF the Amazon Bedrock request fails or does not respond within 60 seconds, THEN THE AI_Service SHALL mark the analysis as failed, SHALL NOT store any generated item, SHALL preserve the uploaded Photograph, and SHALL return an error indication to the User that the analysis failed.

### Requirement 8: Contextual Questions

**User Story:** As a User, I want gentle questions about the photograph, so that I can recover details I may have forgotten.

#### Acceptance Criteria

1. WHEN analysis completes, THE AI_Service SHALL generate between 3 and 6 Contextual_Questions about information that is not visible in the Photograph, such as who, when, where, and the occasion, within 10 seconds of analysis completion.
2. THE AI_Service SHALL phrase each Contextual_Question as a single question of no more than 200 characters that ends with a question mark and SHALL NOT embed an assumed answer.
3. WHEN a User answers a Contextual_Question, THE Memory_Service SHALL store the answer as Family_Provided content linked to the question and the Photograph and SHALL display the saved answer to the User within 2 seconds.
4. WHEN a User skips a Contextual_Question, THE Memory_Service SHALL mark the question as Skipped and SHALL keep it available for later answering.
5. WHEN a User answers a Contextual_Question that is marked Skipped, THE Memory_Service SHALL remove the Skipped mark and store the answer as specified in criterion 3.
6. THE Rescue_Memories_App SHALL allow answers of 1 to 2000 characters.
7. IF an answer is empty, consists only of whitespace, or exceeds 2000 characters, THEN THE Rescue_Memories_App SHALL display a validation message indicating the allowed length of 1 to 2000 characters, SHALL NOT save the answer, and SHALL retain the text the User entered in the input field.
8. IF the AI_Service fails to generate Contextual_Questions or the answer cannot be saved, THEN THE Rescue_Memories_App SHALL display an error message indicating the failure, SHALL retain the text the User entered, and SHALL allow the User to retry.
9. WHERE a Memorial has Family_Confirmed Memories, THE AI_Service SHALL exclude from new Contextual_Questions any detail already answered in a confirmed Memory for the same Photograph.

### Requirement 9: Review, Edit, Reject, and Confirm

**User Story:** As a family member, I want to review, correct, reject, or confirm what the AI suggested, so that only what I trust becomes part of the family record.

#### Acceptance Criteria

1. WHEN analysis completes, THE Rescue_Memories_App SHALL present the Photograph beside the Photo_Description, Memory_Suggestions, and Contextual_Questions in a review view, with the label "Awaiting family review".
2. WHEN a User accepts a Memory_Suggestion with Review_Status Pending_Review, THE Memory_Service SHALL create a Memory from the suggestion with Provenance Family_Confirmed and Review_Status Confirmed, and SHALL retain the original AI text unchanged.
3. WHEN a User edits a Memory_Suggestion and saves an edit of 1 to 5000 characters, THE Memory_Service SHALL store the edited text with Provenance Family_Edited, SHALL retain the original AI text unchanged, and SHALL keep Review_Status Pending_Review until the User confirms.
4. WHEN a User confirms a Family_Edited Memory, THE Memory_Service SHALL set Provenance to Family_Confirmed and Review_Status to Confirmed while keeping the edited text as the displayed content.
5. WHEN a User rejects a Memory_Suggestion, THE Memory_Service SHALL set Review_Status to Rejected, SHALL retain the suggestion text, and SHALL exclude the suggestion from the Memorial's displayed Memories.
6. WHEN a User restores a Rejected Memory_Suggestion, THE Memory_Service SHALL set Review_Status to Pending_Review and SHALL leave the suggestion's Provenance and text unchanged.
7. WHEN a User submits a personal story, name, date, place, or context note of 1 to 5000 characters, THE Memory_Service SHALL store it as a Memory with Provenance Family_Provided and Review_Status Pending_Review.
8. WHEN a User confirms a Family_Provided Memory, THE Memory_Service SHALL set Provenance to Family_Confirmed and Review_Status to Confirmed.
9. THE Memory_Service SHALL accept a personal story, edit, or context note of 1 to 5000 characters.
10. IF a User submits an empty story or a story longer than 5000 characters, THEN THE Memory_Service SHALL reject the submission, SHALL display a validation message stating the allowed length of 1 to 5000 characters, and SHALL create or change no Memory.
11. WHEN a User confirms or rejects an item, THE Rescue_Memories_App SHALL update the item's displayed state within 1 second of receiving the server response.
12. IF a confirm, reject, restore, edit, or accept request fails or times out after 10 seconds, THEN THE Rescue_Memories_App SHALL display an error message indicating the action failed, SHALL keep the item's previously displayed state, and SHALL leave the stored Provenance and Review_Status unchanged.
13. THE Memory_Service SHALL NOT change the Provenance or Review_Status of any Memory without an explicit User action.
14. IF a User attempts to review a Memory in a Memorial the User does not own, THEN THE Memory_Service SHALL return an HTTP 404 response and SHALL leave the Memory unchanged.
15. WHEN a Photograph is reanalyzed, THE Memory_Service SHALL add new AI_Generated items with Review_Status Pending_Review and SHALL NOT modify or delete any Family_Provided, Family_Edited, or Family_Confirmed Memory.

### Requirement 10: Memory Records, Source, and Provenance

**User Story:** As a family member, I want every memory to show where it came from, so that I never confuse a guess with a family fact.

#### Acceptance Criteria

1. THE Memory_Service SHALL store with each Memory its Memorial, its source Photograph when applicable, its Provenance, its Review_Status, and its creation and last-updated timestamps, where the last-updated timestamp changes on every edit and is never earlier than the creation timestamp.
2. WHEN the Memory_Service creates a Memory from the output of a Processing_Job, THE Memory_Service SHALL store the identifier of that Processing_Job with the Memory.
3. THE Rescue_Memories_App SHALL display exactly one visible text label for the Provenance of every Memory, chosen from "AI suggestion", "Family-provided", "Family-edited", and "Family-confirmed", and matching the stored Provenance of that Memory.
4. THE Rescue_Memories_App SHALL render AI_Generated content with at least one visual cue other than color (border style, icon, or text label) that is absent from the rendering of Family_Confirmed content, so that the two are distinguishable in a grayscale rendering.
5. WHEN the User selects the view-original control on a Memory with Provenance Family_Edited, THE Rescue_Memories_App SHALL display the original AI suggestion text and the current edited text together on the same screen, each with its own label.
6. WHEN the Rescue_Memories_App displays a Memory that has a source Photograph, THE Rescue_Memories_App SHALL display that Photograph with a link that opens the full Photograph.
7. THE Rescue_Memories_App SHALL display Provenance labels as text that is visible without hover, focus, or tap interaction, and SHALL NOT rely on tooltips to convey Provenance.
8. WHEN the Rescue_Memories_App displays a Family_Confirmed Memory, THE Rescue_Memories_App SHALL present it in an archival editorial layout on a Memory Paper surface with the memory title in the serif typeface.
9. WHEN Family_Confirmed content and an AI_Generated item address the same detail, THE Rescue_Memories_App SHALL display the Family_Confirmed content as the primary content and SHALL display the AI_Generated item, if shown, as secondary content with the "AI suggestion" label.
10. WHEN a Memory is edited, THE Memory_Service SHALL retain every prior version of that Memory, including each version's text, Provenance, and timestamp, and SHALL NOT delete any of them.
11. IF saving an edit to a Memory fails, THEN THE Memory_Service SHALL keep the Memory and its Provenance history unchanged, and THE Rescue_Memories_App SHALL display an error message indicating that the edit was not saved.
12. IF the source Photograph of a Memory cannot be loaded, THEN THE Rescue_Memories_App SHALL display a placeholder with text indicating the Photograph is unavailable and SHALL still display the Memory and its Provenance label.

### Requirement 11: Candle States

**User Story:** As a User, I want each memorial's candle to show the true state of its memories, so that the altar reflects real preservation progress.

#### Acceptance Criteria

1. THE Candle_Calculator SHALL derive the Candle_State of a Memorial only from stored Memory, Memory_Suggestion, and Processing_Job data.
2. WHEN the Candle_State of a Memorial is calculated and the Memorial has at least one Memory_Suggestion with Review_Status Pending_Review, or at least one Processing_Job with status Pending or Processing, THE Candle_Calculator SHALL return Pale_Flame regardless of the number of Confirmed Memories.
3. WHEN the Candle_State of a Memorial is calculated and the Memorial has zero Memory_Suggestions with Review_Status Pending_Review, zero Processing_Jobs with status Pending or Processing, and at least one Memory with Review_Status Confirmed, THE Candle_Calculator SHALL return Golden_Flame.
4. WHEN the Candle_State of a Memorial is calculated and the Memorial has zero Memory_Suggestions with Review_Status Pending_Review, zero Processing_Jobs with status Pending or Processing, and zero Memories with Review_Status Confirmed (including a Memorial with no stored data), THE Candle_Calculator SHALL return Unlit.
5. THE Candle_Calculator SHALL return the same Candle_State for the same stored data regardless of call order or repetition, and SHALL NOT modify stored data when calculating.
6. IF the stored data for a Memorial cannot be read when the Candle_State is calculated, THEN THE Rescue_Memories_App SHALL keep the previously displayed Candle_State unchanged and SHALL display an error message indicating the candle state could not be updated.
7. WHEN the User confirms the last Pending_Review item of a Memorial that has no active Processing_Jobs and at least one Confirmed Memory, THE Rescue_Memories_App SHALL start the transition to Golden_Flame within 2 seconds of the confirmation.
8. THE Rescue_Memories_App SHALL display the Candle_State on each niche and on the Memorial page, and both displays SHALL show the same Candle_State for the same Memorial.
9. THE Rescue_Memories_App SHALL pair each Candle_State with a text label, "Unlit" for Unlit, "Awaiting review" for Pale_Flame, and "Confirmed" for Golden_Flame, so that state is not conveyed by color alone.
10. THE Rescue_Memories_App SHALL render the Golden_Flame with the Candle Gold and Soft Amber colors and SHALL render the Pale_Flame with lower saturation and lower luminosity than the Golden_Flame.
11. WHEN the displayed Candle_State changes, THE Rescue_Memories_App SHALL animate the change as a single fade lasting between 300 and 800 milliseconds, with no continuous flicker or repeated animation.
12. THE Rescue_Memories_App SHALL provide no control that sets Candle_State directly.

### Requirement 12: Processing, Loading, Empty, Success, and Failure States

**User Story:** As a User, I want clear and calm feedback at every step, so that I always understand what the application is doing.

#### Acceptance Criteria

1. THE Rescue_Memories_App SHALL display each Photograph with exactly one Processing_State_Label derived from stored data, and SHALL select the label using the precedence order in criterion 2.
2. THE Rescue_Memories_App SHALL map Photograph status to Processing_State_Label, evaluated in this order with the first match applying: upload rejected or Processing_Job Failed to "Failed"; upload in progress to "Uploading"; Processing_Job Pending to "Waiting for recovery"; Processing_Job Processing to "Recovering memory"; Processing_Job Completed with at least one Pending_Review item to "Awaiting family review"; Processing_Job Completed with at least one Confirmed Memory and zero Pending_Review items to "Confirmed"; Processing_Job Completed with neither of the previous two conditions to "Memory recovered".
3. WHILE a Photograph's Processing_Job has not reached Completed, THE Rescue_Memories_App SHALL NOT display the Processing_State_Label "Memory recovered", "Awaiting family review", or "Confirmed" for that Photograph.
4. WHEN a Photograph's Processing_Job reaches Completed, THE Rescue_Memories_App SHALL reveal the Photo_Description using a fade transition with a duration between 200 and 800 milliseconds.
5. WHILE data for a page is loading, THE Rescue_Memories_App SHALL display a loading state and SHALL announce "loading" status to assistive technology once, without moving keyboard focus.
6. IF a page's data load takes longer than 10 seconds, THEN THE Rescue_Memories_App SHALL replace the loading state with a human-readable message and a retry action.
7. WHILE an Altar, Memorial, or Photograph list contains zero items, THE Rescue_Memories_App SHALL display one contextual message of at most 160 characters and exactly one primary next action.
8. WHEN a create, edit, confirm, or delete action succeeds, THE Rescue_Memories_App SHALL display a success message within 1 second, keep it visible for at least 5 seconds, and announce it to assistive technology without moving keyboard focus.
9. IF a server request fails, THEN THE Rescue_Memories_App SHALL display a human-readable message stating that the action did not complete and giving one next step, SHALL preserve the data the User has entered, and SHALL NOT display stack traces, database messages, or infrastructure details.
10. IF a network request fails, THEN THE Rescue_Memories_App SHALL preserve all text the User has typed in the current form, display an error message that is announced to assistive technology, and offer a retry action that resubmits the preserved text.
11. WHERE the User's device has the prefers-reduced-motion setting enabled, THE Rescue_Memories_App SHALL replace fade, reveal, and candle transitions with a state change that completes in 0 milliseconds.

### Requirement 13: Privacy and Authorization

**User Story:** As a User, I want only me to see my family's memories, so that I can trust the product with private material.

#### Acceptance Criteria

1. WHEN a User reads or writes an Altar, Memorial, Photograph, Memory, Memory_Suggestion, Contextual_Question, or Processing_Job, THE Rescue_Memories_App SHALL verify on the server, before performing the operation, that the acting User owns the record.
2. IF a User requests a record that the User does not own or that does not exist, THEN THE Rescue_Memories_App SHALL return an HTTP 404 response with an identical body and no record data, so that the response for a non-owned record cannot be distinguished from the response for a nonexistent record, and SHALL leave the record unchanged.
3. WHEN a request is received, THE Rescue_Memories_App SHALL perform the ownership check regardless of whether input validation passes, and SHALL return the 404 response from criterion 2 for a non-owned record even if the input is invalid.
4. IF server-side input validation fails, THEN THE Rescue_Memories_App SHALL reject the request without persisting any change and SHALL return an error response with a machine-readable error type and a message indicating which field failed, using the same response structure for all validation errors.
5. THE Rescue_Memories_App SHALL send no Photograph, Memory text, or personal content to any third party other than Amazon Bedrock, and SHALL send content to Amazon Bedrock only when the User requests an analysis.
6. THE Rescue_Memories_App SHALL NOT write Photograph content, Memory text, or User answers to Contextual_Questions to application logs at any log level.
7. WHEN the Rescue_Memories_App serves an authenticated page, THE Rescue_Memories_App SHALL include a noindex directive in the response headers (X-Robots-Tag: noindex).
8. WHILE running in the production environment, THE Rescue_Memories_App SHALL include the Content-Security-Policy, X-Content-Type-Options (value nosniff), Referrer-Policy, and Strict-Transport-Security headers on every HTML response.
9. IF a User sends more than 30 requests in any 60-second window to the upload-initiation or analysis-retry endpoints (counted together per User), THEN THE Rescue_Memories_App SHALL return an HTTP 429 response indicating when the User may retry, and SHALL not process the excess requests.
10. THE Rescue_Memories_App SHALL read all secrets, including AWS credentials, session secrets, and database credentials, from environment variables and SHALL contain no secret values in files tracked by source control.
11. THE Rescue_Memories_App SHALL grant the application's AWS identity only the permissions to read, write, and delete objects in the application's S3 bucket and to invoke the Amazon Bedrock model used for analysis, and no other AWS permissions.
12. WHEN a User opens the upload screen before having completed a first upload, THE Rescue_Memories_App SHALL display a statement in plain language that the photograph is sent to an AI service for analysis, and SHALL display it before the file selection control is enabled.

### Requirement 14: Deletion

**User Story:** As a User, I want to permanently delete my altar and everything in it, so that I stay in control of my family's data.

#### Acceptance Criteria

1. WHEN a User selects delete Altar, THE Rescue_Memories_App SHALL display a confirmation dialog that states the deletion is permanent and keeps the confirm control disabled until the text the User types exactly matches the Altar name (case-sensitive, 1 to 100 characters).
2. WHEN a User confirms Altar deletion, THE Deletion_Service SHALL delete the Altar, its Memorials, Photographs, Memories, Memory_Suggestions, Contextual_Questions, and Processing_Jobs from the database, and SHALL cancel any Processing_Job of that Altar that is still running.
3. WHEN a User confirms Altar deletion, THE Deletion_Service SHALL delete all Original_Media belonging to that Altar from the Media_Store.
4. IF deletion of an object in the Media_Store fails, THEN THE Deletion_Service SHALL record the failure, retry the deletion up to 5 times at intervals of 60 seconds, and display the failure to the User until the object is removed.
5. IF the Deletion_Service still cannot delete an object in the Media_Store after 5 retries, THEN THE Deletion_Service SHALL mark the deletion as incomplete, SHALL keep the failure displayed to the User, and SHALL keep the object on the retry list.
6. WHEN deletion completes, THE Deletion_Service SHALL leave 0 Media_Store objects and 0 database records that belong to the deleted Altar.
7. WHEN a User deletes a single Photograph after confirming, THE Deletion_Service SHALL delete the Photograph, its Original_Media, its Processing_Jobs, and its unconfirmed Memory_Suggestions.
8. WHERE a Family_Confirmed Memory derives from a deleted Photograph, THE Deletion_Service SHALL ask the User whether to keep or delete that Memory, SHALL keep it with its source marked as removed if the User chooses to keep it, and SHALL delete it if the User chooses to delete it.
9. WHEN a User selects delete account and confirms, THE Deletion_Service SHALL delete the User, the Altar, and all associated data and media.
10. WHEN a Memorial or Altar deletion completes, THE Rescue_Memories_App SHALL invalidate all outstanding Signed_URLs for the deleted objects by removing the underlying objects, so that any request using those Signed_URLs fails.
11. THE Rescue_Memories_App SHALL require explicit User confirmation before executing every deletion action, and SHALL make no deletion if the User cancels or dismisses the confirmation.

### Requirement 15: AI Safety and Ethical Boundaries

**User Story:** As a family member, I want AI to act only as an archivist, so that no one invents or imitates my loved one.

#### Acceptance Criteria

1. THE AI_Service SHALL use instructions that define the AI role as a memory archivist and that prohibit inventing biographical facts, identifying people, fabricating memories, simulating conversation, and imitating a voice, in every request sent to the AI model.
2. THE AI_Service SHALL NOT identify a person in a Photograph by name, relationship, or identity unless the name is present as legible text in the Photograph, where legible means a name that a User can read in the Photograph without enlargement beyond 200%.
3. THE AI_Service SHALL NOT generate any content presented as spoken or written by a deceased person, including quotations, letters, messages, and dialogue.
4. THE Rescue_Memories_App SHALL provide no chat interface and no feature that converses with or as a deceased person.
5. THE Rescue_Memories_App SHALL provide no voice synthesis or voice cloning feature.
6. WHILE AI_Generated content has not been confirmed by the User, THE Rescue_Memories_App SHALL display a visible "AI-generated" label adjacent to that content on every screen where it appears.
7. WHILE content is AI_Generated and unconfirmed, THE Memory_Service SHALL NOT display it as a confirmed Memory and SHALL NOT count it toward the Golden_Flame state.
8. WHEN reanalysis or new AI output is produced, THE Memory_Service SHALL store the output as separate AI_Generated content and SHALL NOT overwrite or modify Original_Media, Family_Provided content, Family_Edited content, or Family_Confirmed content.
9. IF AI output contains a first-person statement, a dialogue, or a named person not legible in the Photograph, THEN THE AI_Service SHALL discard each such item before storage, store the remaining items, and keep the discarded item out of all User-visible screens and stored data.
10. WHEN the AI_Service produces a result, THE AI_Service SHALL record the model identifier, prompt version, and timestamp in UTC with the result as AI provenance, and the record SHALL be retrievable together with that result.
11. THE Rescue_Memories_App SHALL describe the AI as an assistant that helps recover details and SHALL NOT present it as a person or as the loved one, including in names, avatars, and first-person wording in any User-visible text.
12. IF the AI_Service cannot record the model identifier, prompt version, or timestamp for a result, THEN THE AI_Service SHALL NOT store that result, SHALL show the User an error indicating the result was not saved, and SHALL leave existing Memory content unchanged.

### Requirement 16: Accessibility and Responsive Design

**User Story:** As a User on any device and with any ability, I want a comfortable and accessible experience, so that I can preserve memories without barriers.

#### Acceptance Criteria

1. THE Rescue_Memories_App SHALL render every page without horizontal scrolling at viewport widths from 320 pixels to 1920 pixels, using a mobile-first layout.
2. THE Rescue_Memories_App SHALL meet a contrast ratio of at least 4.5:1 for normal text, at least 3:1 for large text (at least 24 CSS pixels, or at least 18.66 CSS pixels bold), and at least 3:1 for interactive element boundaries, focus indicators, and icons that convey information, per WCAG 2.1 Level AA, against the defined palette.
3. THE Rescue_Memories_App SHALL allow every interactive control to be operated by keyboard alone, with focus order matching the visual reading order, and with a visible focus indicator that has a contrast ratio of at least 3:1 against adjacent colors.
4. THE Rescue_Memories_App SHALL use the Memorial name as alt text for Memorial portraits.
5. THE Rescue_Memories_App SHALL use the User-provided caption as alt text for a Photograph that has one, and SHALL use the Photo_Description as alt text for a Photograph that has no User-provided caption.
6. IF a Photograph has neither a User-provided caption nor a Photo_Description, THEN THE Rescue_Memories_App SHALL render the Photograph with an empty alt attribute so assistive technology skips it.
7. WHEN a dialog opens, THE Rescue_Memories_App SHALL move focus into the dialog, keep Tab and Shift+Tab focus cycling within the dialog, expose an accessible name for the dialog, and return focus to the control that opened it when the dialog closes.
8. WHEN a User presses the Escape key while a dialog is open, THE Rescue_Memories_App SHALL close the dialog without submitting its content.
9. THE Rescue_Memories_App SHALL use semantic HTML landmarks (header, nav, main, footer) on every page, with exactly one main landmark per page, and SHALL associate every form field with a visible text label.
10. WHEN a loading, success, or error state change occurs, THE Rescue_Memories_App SHALL announce the change to assistive technology through a live region within 1 second, using polite priority for loading and success states and assertive priority for error states.
11. THE Rescue_Memories_App SHALL convey Candle_State, Provenance, and Processing_State_Label through visible text in addition to color or imagery.
12. WHILE the viewport width is 1023 pixels or less, THE Rescue_Memories_App SHALL render every interactive control with a touch target of at least 44 by 44 CSS pixels.
13. THE Rescue_Memories_App SHALL render uploaded Photographs without distortion, preserving the original aspect ratio.
14. WHEN a User reviews AI suggestions on a viewport narrower than 768 pixels, THE Rescue_Memories_App SHALL present the Photograph and the review controls in a single column that allows reviewing and confirming without horizontal scrolling.

### Requirement 17: Experience, Tone, and Visual Identity

**User Story:** As a User, I want the application to feel like a peaceful sanctuary, so that preserving memories feels respectful and meaningful.

#### Acceptance Criteria

1. THE Rescue_Memories_App SHALL render Memorial names, memory titles, and emotional headlines in the serif typeface, and SHALL render navigation, forms, buttons, metadata, and body text in the sans-serif typeface, on 100% of screens.
2. THE Rescue_Memories_App SHALL use Midnight Indigo (#101728) as the primary background color and Warm Ivory (#F5F0E7) as the primary text color on dark backgrounds, with a contrast ratio of at least 4.5:1 for body text.
3. THE Rescue_Memories_App SHALL use Candle Gold (#B98A45) only for elements that represent remembrance, recovered memories, or confirmed family stories, and SHALL NOT use it for any other element.
4. WHEN a view has no content to display, THE Rescue_Memories_App SHALL show empty-state copy that names the missing item in context (for example, the Memorial or Photograph it relates to) and SHALL include one next-step action the User can take.
5. THE Rescue_Memories_App SHALL NOT display confetti, particles, fireworks, game-style rewards, points, streaks, or progress badges on any screen.
6. THE Rescue_Memories_App SHALL limit every animation to a duration of 800 milliseconds or less, SHALL play each animation at most once per triggering event, and SHALL NOT loop any animation.
7. WHEN the application is first started with seeded demonstration content enabled, THE Rescue_Memories_App SHALL provide at least one Memorial with at least one Photograph in each Candle_State.
8. WHEN a first-time User with no prior account starts at sign-up, THE Rescue_Memories_App SHALL allow the User to reach a confirmed Memory using only on-screen labels, prompts, and actions, with no external documentation, and with each screen presenting exactly one primary action.
9. IF the seeded demonstration content fails to load, THEN THE Rescue_Memories_App SHALL display an error message indicating that demonstration content is unavailable and SHALL keep the User's existing data unchanged.

### Requirement 18: Persistence, Data Integrity, and Deployment

**User Story:** As a developer, I want a reliable and reproducible foundation, so that the demo is stable and the data stays consistent.

#### Acceptance Criteria

1. THE Rescue_Memories_App SHALL persist data in MySQL through Prisma with explicit relations, foreign key constraints on every relation, and an index on every column that stores an owner reference or is used as a lookup filter.
2. THE Rescue_Memories_App SHALL apply all schema changes through Prisma migrations, with no schema change applied outside a migration file.
3. THE Rescue_Memories_App SHALL store no Photograph file content in the database, and SHALL store only a storage reference of at most 1,024 characters for each Photograph.
4. THE Rescue_Memories_App SHALL record a creation timestamp and an update timestamp on every persisted entity, with the creation timestamp unchanged by later updates and the update timestamp set to the time of each modification.
5. THE Rescue_Memories_App SHALL be built with TypeScript in strict mode and organized into modules by domain: Authentication, Altars, Memorials, Memories, Media, AI Processing, Questions, Privacy, and Storage.
6. THE Rescue_Memories_App SHALL provide a .env.example file that lists every environment variable the application reads at startup, with an empty or placeholder value for each variable and no real secret or credential.
7. THE Rescue_Memories_App SHALL be deployable with Docker on a Linux VPS by following written, ordered steps that start from a clean host and end with the application responding to requests, using no step that is undocumented.
8. THE Rescue_Memories_App SHALL be covered by Vitest tests for authorization, Altar and Memory ownership, AI provenance, family edits, Candle_State derivation, upload validation, Processing_Job state transitions, and deletion integrity, with at least one passing test and one failing-input test for each area.
9. WHERE a behavior is a universal rule over many inputs, THE Rescue_Memories_App SHALL be covered by fast-check property tests run with at least 100 generated cases each, including: for all Memorials, Candle_State is a pure function of stored data (idempotent); for all Memories, AI-originated content never has Provenance Family_Confirmed without an explicit User action; for all users A and B, A cannot read or modify B's records; and for all uploaded files, files failing validation are never marked Available.
10. WHEN a feature is submitted as complete, THE Rescue_Memories_App SHALL pass the linting command and the TypeScript type-check command with zero errors and zero warnings.
11. IF a database write violates a foreign key constraint or a uniqueness constraint, THEN THE Rescue_Memories_App SHALL reject the operation, return an error indicating the constraint violation to the caller, and leave all previously persisted data unchanged.

## Non-Functional Summary

| Area | Measurable target |
|---|---|
| Performance | Altar page interactive within 3 seconds on a simulated mid-range mobile device over a fast 3G profile with up to 12 Memorials |
| Analysis latency | Photograph analysis reaches Completed or Failed within 60 seconds |
| Upload limits | 10 MB maximum; JPEG, PNG, WebP only |
| Signed URL lifetime | Upload at most 5 minutes; download at most 15 minutes |
| Security | Server-side authorization on every record operation; private S3 bucket; hashed passwords; rate limits |
| Accessibility | WCAG 2.1 AA contrast; full keyboard operation; reduced-motion support |
| Responsiveness | 320 px to 1920 px without horizontal scrolling |
| Reliability | Automatic retry up to 3 times for failed analysis; user-initiated retry always available |
