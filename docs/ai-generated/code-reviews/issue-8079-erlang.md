## Summary

Machine analysis found **200** finding(s), **199** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: (unspecified)
- Head: (unspecified)
- Files: 0 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

request-changes

## Gate

- Blocking bugs: 199
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: WebUI/src/main/webapp/WEB-INF/config/spring/install-beans.xml:26
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 2 -- Severity: bug

- File: WebUI/src/main/webapp/WEB-INF/config/spring/local-beans-template.xml:30
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 3 -- Severity: bug

- File: deliverytiersuite/delivery-tier-suite/delivery-tier-distribution/src/test/java/com/percussion/delivery/distribution/DtsTomcatUsersDigestTest.java:65
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 4 -- Severity: bug

- File: deployer/src/test/java/com/percussion/rx/config/test/PSConfigNormalizerTest.java:94
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 5 -- Severity: bug

- File: deployer/src/test/java/com/percussion/rx/config/test/PSConfigNormalizerTest.java:130
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 6 -- Severity: bug

- File: deployer/src/test/java/com/percussion/rx/config/test/PSConfigNormalizerTest.java:188
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 7 -- Severity: bug

- File: deployer/src/test/java/com/percussion/rx/config/test/PSConfigMapperTest.java:147
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 8 -- Severity: bug

- File: modules/ai-shared-develop/src/main/resources/instructions/code-review-generic.instructions.md:148
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: stripe-access-token
- Description: [stripe-access-token] Found a Stripe Access Token, posing a risk to payment processing services and sensitive financial data. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 9 -- Severity: bug

- File: modules/perc-auditlog/src/test/java/com/intsof/percussioncms/auditlog/redact/AuditRedactorTest.java:55
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: jwt
- Description: [jwt] Uncovered a JSON Web Token, which may lead to unauthorized access to web applications and sensitive user data. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 10 -- Severity: bug

- File: modules/perc-auditlog/src/test/java/com/intsof/percussioncms/auditlog/redact/AuditRedactorTest.java:64
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: jwt
- Description: [jwt] Uncovered a JSON Web Token, which may lead to unauthorized access to web applications and sensitive user data. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 11 -- Severity: bug

- File: modules/perc-legacy/src/test/java/com/percussion/legacy/security/deprecated/PSAesTest.java:32
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 12 -- Severity: bug

- File: modules/perc-legacy/src/test/java/com/percussion/legacy/security/deprecated/PSAesCBCDeprecationTest.java:82
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 13 -- Severity: bug

- File: modules/perc-legacy/src/test/java/com/percussion/legacy/security/deprecated/PSAesCBCDeprecationTest.java:90
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 14 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.FileAssetWidget/psx_archiveManifest.xml:40
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 15 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.FileAssetWidget/psx_archiveManifest.xml:48
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 16 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.ImageAutoListWidget/psx_archiveManifest.xml:42
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 17 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.PageAutoListWidget/psx_archiveManifest.xml:107
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 18 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.Baseline/psx_archiveManifest.xml:219
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 19 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.Baseline/psx_archiveManifest.xml:261
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 20 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.Baseline/psx_archiveManifest.xml:268
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 21 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.Baseline/psx_archiveManifest.xml:377
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 22 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.Baseline/psx_archiveManifest.xml:414
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 23 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.Baseline/psx_archiveManifest.xml:421
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 24 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.Baseline/psx_archiveManifest.xml:428
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 25 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.Baseline/psx_archiveManifest.xml:435
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 26 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.Baseline/psx_archiveManifest.xml:450
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 27 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.Baseline/psx_archiveManifest.xml:464
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 28 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.Baseline/psx_archiveManifest.xml:471
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 29 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.defaultLanguage/psx_archiveManifest.xml:14
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 30 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.defaultLanguage/psx_archiveManifest.xml:50
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 31 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.eventWidget/psx_archiveManifest.xml:49
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 32 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseWidgets/psx_archiveManifest.xml:41
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 33 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseWidgets/psx_archiveManifest.xml:62
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 34 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseWidgets/psx_archiveManifest.xml:76
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 35 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseWidgets/psx_archiveManifest.xml:126
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 36 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseTemplates/psx_archiveManifest.xml:89
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 37 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseTemplates/psx_archiveManifest.xml:96
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 38 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseTemplates/psx_archiveManifest.xml:129
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 39 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseTemplates/psx_archiveManifest.xml:136
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 40 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseTemplates/psx_archiveManifest.xml:143
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 41 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseTemplates/psx_archiveManifest.xml:164
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 42 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseTemplates/psx_archiveManifest.xml:171
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 43 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseTemplates/psx_archiveManifest.xml:178
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 44 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseTemplates/psx_archiveManifest.xml:191
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 45 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseTemplates/psx_archiveManifest.xml:198
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 46 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseTemplates/psx_archiveManifest.xml:275
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 47 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseTemplates/psx_archiveManifest.xml:289
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 48 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseTemplates/psx_archiveManifest.xml:296
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 49 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseTemplates/psx_archiveManifest.xml:303
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 50 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseTemplates/psx_archiveManifest.xml:310
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 51 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseTemplates/psx_archiveManifest.xml:317
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 52 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseTemplates/psx_archiveManifest.xml:331
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 53 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseTemplates/psx_archiveManifest.xml:345
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 54 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseTemplates/psx_archiveManifest.xml:352
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 55 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.baseTemplates/psx_archiveManifest.xml:359
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 56 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.openGraphWidget/psx_archiveManifest.xml:46
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 57 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.openGraphWidget/psx_archiveManifest.xml:53
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 58 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.openGraphWidget/psx_archiveManifest.xml:60
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 59 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.nav/psx_archiveManifest.xml:87
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 60 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.nav/psx_archiveManifest.xml:101
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 61 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.nav/psx_archiveManifest.xml:115
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 62 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.twitterSummaryCards/psx_archiveManifest.xml:42
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 63 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widget.archiveList/psx_archiveManifest.xml:28
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 64 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widget.blogIndexPage/psx_archiveManifest.xml:41
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 65 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widget.calendar/psx_archiveManifest.xml:260
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 66 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widget.categoryList/psx_archiveManifest.xml:134
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 67 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widget.directory/psx_archiveManifest.xml:219
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 68 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widget.directory/psx_archiveManifest.xml:241
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 69 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widget.directory/psx_archiveManifest.xml:281
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 70 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widget.directory/psx_archiveManifest.xml:296
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 71 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widget.fileAutoList/psx_archiveManifest.xml:157
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 72 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widget.commentForm/psx_archiveManifest.xml:97
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 73 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widget.imageSlider/psx_archiveManifest.xml:79
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 74 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widget.login/psx_archiveManifest.xml:13
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 75 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widget.form/psx_archiveManifest.xml:282
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 76 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widget.poll/psx_archiveManifest.xml:20
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 77 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:84
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 78 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:229
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 79 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:416
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 80 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:517
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 81 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:557
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 82 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:563
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 83 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:691
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 84 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:713
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 85 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:954
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 86 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widget.registration/psx_archiveManifest.xml:34
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 87 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widget.secureLogin/psx_archiveManifest.xml:7
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 88 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widget.socialButtons/psx_archiveManifest.xml:28
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 89 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widget.title/psx_archiveManifest.xml:42
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 90 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widget.taglist/psx_archiveManifest.xml:136
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 91 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widgets.Redirect/psx_archiveManifest.xml:35
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 92 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widgets.blog/psx_archiveManifest.xml:28
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 93 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:1342
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 94 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:1401
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 95 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:1409
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 96 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:1446
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 97 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:1454
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 98 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widgets.lists/psx_archiveManifest.xml:21
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 99 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widgets.image/psx_archiveManifest.xml:85
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 100 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widgets.image/psx_archiveManifest.xml:92
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 101 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.widgets.image/psx_archiveManifest.xml:106
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 102 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.workflow/psx_archiveManifest.xml:40
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 103 -- Severity: bug

- File: modules/perc-packages/src/main/resources/Packages/perc.workflow/psx_archiveManifest.xml:47
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 104 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:2109
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 105 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:2247
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 106 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:2250
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 107 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:2594
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 108 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:2622
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 109 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:2724
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 110 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:2782
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 111 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:2884
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 112 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:3461
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 113 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:3649
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 114 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:3702
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 115 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:3736
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: sumologic-access-token
- Description: [sumologic-access-token] Uncovered a SumoLogic Access Token, which could lead to unauthorized access to log data and analytics insights. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 116 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:3856
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 117 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:4121
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 118 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:4667
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 119 -- Severity: bug

- File: modules/perc-toolkit/packages/soln.listbuilder/psx_archiveManifest.xml:35
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 120 -- Severity: bug

- File: modules/perc-toolkit/packages/soln.listbuilder/psx_archiveManifest.xml:55
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 121 -- Severity: bug

- File: modules/perc-toolkit/packages/soln.listbuilder/psx_archiveManifest.xml:74
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 122 -- Severity: bug

- File: modules/perc-toolkit/packages/soln.listbuilder/psx_archiveManifest.xml:81
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 123 -- Severity: bug

- File: modules/perc-toolkit/packages/soln.listbuilder/psx_archiveManifest.xml:114
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 124 -- Severity: bug

- File: modules/perc-toolkit/packages/soln.listbuilder/psx_archiveManifest.xml:121
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 125 -- Severity: bug

- File: modules/perc-toolkit/packages/soln.listbuilder/psx_archiveManifest.xml:164
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 126 -- Severity: bug

- File: modules/perc-toolkit/packages/soln.listbuilder/psx_archiveManifest.xml:177
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 127 -- Severity: bug

- File: modules/perc-toolkit/packages/soln.listbuilder/psx_archiveManifest.xml:196
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 128 -- Severity: bug

- File: modules/perc-toolkit/packages/soln.listbuilder/psx_archiveManifest.xml:209
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 129 -- Severity: bug

- File: modules/perc-toolkit/packages/soln.listbuilder/psx_archiveManifest.xml:223
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 130 -- Severity: bug

- File: modules/perc-toolkit/packages/soln.listbuilder/psx_archiveManifest.xml:249
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 131 -- Severity: bug

- File: modules/perc-toolkit/packages/soln.listbuilder/psx_archiveManifest.xml:256
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 132 -- Severity: bug

- File: modules/perc-toolkit/packages/soln.listbuilder/psx_archiveManifest.xml:290
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 133 -- Severity: bug

- File: modules/perc-toolkit/packages/soln.listbuilder/psx_archiveManifest.xml:297
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 134 -- Severity: bug

- File: modules/perc-toolkit/packages/soln.listbuilder/psx_archiveManifest.xml:304
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 135 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:4820
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 136 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:4960
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 137 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:5183
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 138 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:5440
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 139 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:5474
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 140 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:6192
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 141 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:6487
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 142 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:6577
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 143 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:6877
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 144 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:6878
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 145 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:6936
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 146 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:6968
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 147 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:7011
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 148 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:7398
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 149 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:8177
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 150 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:8179
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 151 -- Severity: bug

- File: projects/sitemanage/src/main/resources/sitemanage.properties:8
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 152 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:8399
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 153 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:8503
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 154 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:8811
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 155 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:9149
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 156 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:9320
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 157 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:9436
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 158 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:9627
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 159 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:9798
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 160 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:9832
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 161 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:9854
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 162 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:9931
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 163 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:10061
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 164 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:10154
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 165 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:10282
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 166 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:10298
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 167 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:10368
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 168 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:10483
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: sumologic-access-token
- Description: [sumologic-access-token] Uncovered a SumoLogic Access Token, which could lead to unauthorized access to log data and analytics insights. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 169 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:10491
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 170 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:10620
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 171 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:10649
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 172 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:10671
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 173 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:10679
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 174 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:10721
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 175 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:10848
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 176 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:10929
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 177 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:10974
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 178 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:11146
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 179 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:11188
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 180 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:11655
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 181 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:12050
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 182 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:12149
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 183 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:12301
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 184 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:12314
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 185 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:12594
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 186 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:12871
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 187 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:13181
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 188 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:13381
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 189 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:13474
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 190 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:13508
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 191 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:13560
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 192 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:13661
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 193 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:13908
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 194 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:14087
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 195 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:14232
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 196 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:14323
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 197 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:14430
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: sumologic-access-token
- Description: [sumologic-access-token] Uncovered a SumoLogic Access Token, which could lead to unauthorized access to log data and analytics insights. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 198 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:14519
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 199 -- Severity: bug

- File: modules/perc-i18n/scripts/cache/i18n_translate.json:14909
- Rule: `secrets.gitleaks`
- Tool: `gitleaks`
- Pattern-id: generic-api-key
- Description: [generic-api-key] Detected a Generic API Key, potentially exposing access to various services and sensitive operations. (secret redacted)
- Suggestion: Rotate/revoke the credential, remove it from the tree and history if committed, use a secret manager.
- Status: open

### Issue 200 -- Severity: suggestion

- File: modules/segmentation-api/pom.xml:1
- Rule: `poly.osv`
- Tool: `osv-scanner`
- Pattern-id: GHSA-j288-q9x7-2f5v
- Description: [GHSA-j288-q9x7-2f5v] commons-lang:commons-lang@2.3: Apache Commons Lang is vulnerable to Uncontrolled Recursion when processing long inputs
- Suggestion: Upgrade the dependency or apply the advisory fix.
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

I am running `xmllint` and the `perc-i18n` unit tests against the diff; I will report the review results once they complete.
**no actionable regressions**

### Verification summary
- **Diff scope (`origin/main...HEAD`, commit `620385315e`)**:
  - [CmsUi.tmx](modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx): 120 `perc.ui.explorer@*` translation units each append a single inline `<tuv xml:lang="de"><seg>...</seg></tuv>` before `</tu>`; no existing `<tuv>` entries were modified or removed, and no duplicate `de` `<tuv>`s were introduced.
  - [i18n_translate.json](modules/perc-i18n/scripts/cache/i18n_translate.json): 120 cache entries added (0 removed, 0 modified), matching all 120 added `CmsUi.tmx` `de` translations 1:1 by `i18n_translate.cache_key(en_text, "de")`.
- **Policy & contract checks ([AGENTS.md](modules/perc-i18n/AGENTS.md))**:
  - Base tag `de` is declared in `<header>` `<prop type="supportedlanguage">`.
  - All interpolation placeholders (`{name}`, `{count}`, `{ok}`, `{skipped}`, `{failed}`, `{names}`, `{details}`, `{path}`, `{page}`, `{total}`) are preserved verbatim across all 120 translations, with no empty `<seg>` values or self-closing empty elements.
  - `xmllint --noout modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx` passed.
  - `./mvnw -pl modules/perc-i18n test -q` passed.

---

## Slice 3 (2026-12-20, commit 37ba04c09c) — batch-A document-order continuation

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 1 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-helium-low)

No actionable regressions.

Reviewed `git diff origin/main...HEAD` (commit `37ba04c09c`, 3 files in `modules/perc-i18n`):
- [CmsUi.tmx](modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx): 60 `perc.ui.explorer@*` `<tu>` entries backfilled with the 10 target locales (`de`, `es`, `fr`, `it`, `nl`, `pt`, `sv`, `nb`, `pl`, `tr`).
- [i18n_translate.json](modules/perc-i18n/scripts/cache/i18n_translate.json): +600 cache entries matching the new translations.
- [PSExplorerMessagesTmxParityTest.java](modules/perc-i18n/src/test/java/com/percussion/i18n/PSExplorerMessagesTmxParityTest.java): extends `BATCH_A_8486_ENGLISH` with the 60 slice-3 keys and adds `slice3CopyEdit8079_usesFaithfulUiWording` and `slice3CopyEdit8079Cache_agreesWithShippedTmx`.

Verification:
- `cd modules/perc-i18n && ../../mvnw test -Dtest=PSExplorerMessagesTmxParityTest` — passed (`Tests run: 13, Failures: 0, Errors: 0, Skipped: 0`).

## Batch-A slice 4 (#8079, head 174aca3d0b)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 1 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### Codex review

codex unavailable: usage limit hit (retry Dec 27 2026 per CLI message, attempted at head 174aca3d0b); fell back to agy.

### LLM review (agy / gemini-helium-low)

No actionable regressions.

Reviewed `git diff origin/main...HEAD` (commit `174aca3d0b`, 3 files):
- [i18n_translate.json](modules/perc-i18n/scripts/cache/i18n_translate.json) — +540 cache entries (60 keys × 9 locales); valid JSON.
- [CmsUi.tmx](modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx) — +60/−60 lines updating the 60 `<tu>` entries; valid XML.
- [PSExplorerMessagesTmxParityTest.java](modules/perc-i18n/src/test/java/com/percussion/i18n/PSExplorerMessagesTmxParityTest.java#L225-L483) — extends `BATCH_A_8486_ENGLISH` with the same 60 slice-4 keys and updates the Javadoc comment.
