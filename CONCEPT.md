# GitLab Helper

## One-liner
Secure dashboard for gitlab that let a user impersonate a preconfigured user to trigger pre-configured scheduled pipelines or manual jobs of a project pipeline.

## Context

Given limited opportunity of fine-grained access control on gitlab, I need to allow some developers in my team to trigger specific pipelines (scheduled pipelines or manual steps in latest master/main branch pipeline) for which they do not have rights and check progress (knowing if in progress, success or failed) to avoid triggering multiple times the same action.

This helper is meant to be a PWA webapp, with a minimal backend to avoid leaking the GITLAB_API_TOKEN that I will configure via config file to run the actual actions. UI needs to be minimal and easy to use but good looking, with a clear indication of the current status of the pipeline and the actions that can be triggered.

Usage requires authentication, also because I need to maintain an audit log of how logged in and what actions were performed.
An admin user (defined from configuration) of this helper shall also have the ability to see those audit-log and manage rights of registered users, plus defining the actions.
The app allows also new users to register but is the admin who has to assign rights to single pipeline actions. 
Each user can change its own password, and admin can reset any user's password, but no email based recovery mechanism is implemented: admin sets a temporary password for the user, who will be forced to change it at next login.

## Technical Requirements

- PWA webapp
- Minimal backend
- GITLAB_API_TOKEN configured via config file
- UI needs to be minimal and easy to use but good looking
- Clear indication of the current status of the pipeline and the actions that can be triggered
- Authentication
- Audit log
- Admin user
- Users can register
- Admin assigns rights to single pipeline actions
- Users can change their own password
- Admin can reset any user's password
- No email based recovery mechanism
- Store info needed to operate in a low-footprint easy deployable database (sqlite?)
- Dockerize execution so that it can be easily deployed on a Docker stacks setup
- Have good documentation on how to use and configure
- Have good test coverage, consider also running minimal local instance of GitLab OSS for testing purposes