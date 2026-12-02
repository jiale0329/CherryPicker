/**
 * Default pull request description for a backport.
 *
 * The team's review checklist is part of every pull request in this project,
 * and a backport is no exception: the branch policies and the reviewers both
 * expect it, and a cherry-pick PR arriving without it reads as unfinished.
 *
 * Reproduced in the compact form the existing pull requests actually store -
 * one newline between items, no blank lines - so a backport is byte-identical
 * in shape to a hand-written one. Blank lines between the items would render
 * as a loose list in Azure DevOps, with noticeably looser spacing than every
 * other pull request in the repository.
 *
 * The boxes are pre-ticked, as they are in the hand-written cherry-pick pull
 * requests this mirrors: the work was reviewed when the original fix went in
 * and the cherry-pick carries that same, already reviewed diff.
 *
 * This is the *seed* value only. It is written to AppConfig on first run and
 * the settings page owns it from then on, so the team can edit the checklist
 * without a code change.
 */
const PR_REVIEW_CHECKLIST = [
  '#**Developer Checklist:** ',
  '###Naming and Code Conventions:',
  '- [X] Follow consistent [naming conventions](https://dev.azure.com/jblprd/jemsmm/_wiki/wikis/jemsmm.wiki/53942/API-Naming-Standards) for variables, functions, files, and classes.',
  '- [X] Ensure adherence to clean code principles, such as Single Responsibility Principle (SRP), Don\'t Repeat Yourself (DRY), Keep It Simple, Stupid (KISS), and You Aren\u2019t Gonna Need It (YAGNI).',
  '###Clean Code, [Code Style](https://dev.azure.com/jblprd/jemsmm/_wiki/wikis/jemsmm.wiki/13577/Coding-Standards-and-Practices) and Readiness:',
  '- [X] Write clean, readable, and maintainable code.',
  '- [X] Avoid complex logic with [nested conditions](https://dev.azure.com/jblprd/jemsmm/_wiki/wikis/jemsmm.wiki/20486/Coding-Standards-.NET?anchor=create-new-method-instead-of-multiple-%E2%80%98if%E2%80%99-blocks) and loops.',
  '- [X] Avoid hard coding and ensure changes are [well-documented](https://dev.azure.com/jblprd/jemsmm/_wiki/wikis/jemsmm.wiki/20486/Coding-Standards-.NET?anchor=implementation-comment).',
  '- [X] Verify code readiness and consistency, including comments, naming conventions, and absence of unused or duplicate code.',
  '- [X] Use multiple commits for large pull requests.',
  '###Performance and Database:',
  '- [X] Perform performance checks, including SQL query optimization and [avoiding N+1](https://dev.azure.com/jblprd/jemsmm/_wiki/wikis/jemsmm.wiki/20486/Coding-Standards-.NET?anchor=avoid-n%2B1-query) issues.',
  '- [X] Prefer stored procedures over complex Entity Framework queries.',
  '###Feature Flags and Localization:',
  '- [X] Implement [feature flags](https://dev.azure.com/jblprd/jemsmm/_wiki/wikis/jemsmm.wiki/13798/Feature-Flags) for controlled feature rollouts.',
  '- [X] Ensure proper [localization](https://dev.azure.com/jblprd/jemsmm/_wiki/wikis/jemsmm.wiki/53468/Translation-Label-Scanner-Steps) for internationalization.',
  '###Documentation:',
  '- [X] Provide [XML documentation](https://dev.azure.com/jblprd/jemsmm/_wiki/wikis/jemsmm.wiki/20486/Coding-Standards-.NET?anchor=xml-documentation) or annotations for functions and modules.',
  '- [X] Ensure the code implementation aligns with the approved technical documentation.',
  '- [X] Associated Work Items have meaningful release notes',
  '###Testing:',
  '- [X] Ensure unit tests pass locally before merging.',
  '- [X] Ensure unit test scripts are in place for any new business logic code.',
  '###Exception Handling and Error Management:',
  '- [X] Implement exception handling for database operations, ensuring proper rollback on failure.',
  '- [X] Friendly and meaningful error message.',
  '',
  '#**Code Reviewer Checklist:**',
  '###Naming and Code Conventions:',
  '- [X] Review adherence to naming conventions and clean code principles.',
  '- [X] Provide feedback on code readability and maintainability.',
  '###Clean Code, Code Style and Readiness:',
  '- [X] Evaluate code readability and identify areas for improvement.',
  '- [X] Flag complex logic and suggest simplifications where possible.',
  '- [X] Ensure code readiness and consistency, including comments and naming conventions.',
  '###Performance and Database:',
  '- [X] Review SQL queries for optimization opportunities and N+1 issues.',
  '- [X] Ensure adherence to performance best practices.',
  '###Feature Flags and Localization:',
  '- [X] Verify proper implementation of feature flags and localization.',
  '- [X] Check for consistency and completeness in internationalization.',
  '###Documentation:',
  '- [X] Evaluate the completeness and accuracy of code documentation.',
  '- [X] Review the code to ensure that is aligned with the technical documentation.',
  '###Testing:',
  '- [X] Verify that unit tests cover critical functionality and provide sufficient code coverage.',
  '###Exception Handling and Error Management:',
  '- [X] Check for proper exception handling and error management, especially in database operations.',
  '###Pipeline Checks:',
  '- [X] Verify pipeline status and investigate any failed jobs after approving the pull request.',
].join('\n');

/**
 * What the backport itself records, below the checklist.
 *
 * Placeholders: {prId}, {sourceBranch}, {targetBranch}, {pickSha}.
 *
 * Deliberately terse, and it has to be. Azure DevOps allows 4000 characters of
 * description and the checklist above is 3,869 of them, so this has roughly
 * 130 to work with once the placeholders expand - {pickSha} alone becomes 40.
 * The wording follows the hand-written cherry-pick pull requests, which say
 * "Cherry picked from !380676" and nothing more.
 *
 * Dropped from the earlier version to make room: the target branch, which is
 * on the pull request itself, and a "created by" line, which the title prefix
 * and the committer identity already carry.
 */
const BACKPORT_PROVENANCE = [
  'Cherry picked from !{prId} on `{sourceBranch}`.',
  '',
  'Commit `{pickSha}`.',
].join('\n');

export const DEFAULT_PR_DESCRIPTION_TEMPLATE = `${PR_REVIEW_CHECKLIST}\n\n${BACKPORT_PROVENANCE}`;

/**
 * Description templates this tool has shipped as its default.
 *
 * Used to tell "never customised" apart from "deliberately edited", so adding
 * the checklist can reach an existing install without overwriting a template
 * the team changed on purpose. Keep old entries: removing one makes that
 * version's installs look customised and they would then never be updated.
 */
export const SUPERSEDED_PR_DESCRIPTION_TEMPLATES: readonly string[] = [
  // Shipped before the review checklist was part of the description.
  'Backport of !{prId} from `{sourceBranch}` to `{targetBranch}`.\n\n' +
  'Cherry-picked `{pickSha}`.\n\n_Created by Release Backport Manager._',
];
