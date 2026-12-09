{{- define "bd.name" -}}{{ .Chart.Name }}{{- end }}
{{- define "bd.fullname" -}}
{{- if contains .Chart.Name .Release.Name -}}{{ .Release.Name | trunc 63 | trimSuffix "-" }}
{{- else -}}{{ printf "%s-%s" .Release.Name .Chart.Name | trunc 63 | trimSuffix "-" }}{{- end -}}
{{- end }}
{{- define "bd.labels" -}}
app.kubernetes.io/name: {{ include "bd.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ .Chart.Name }}-{{ .Chart.Version }}
{{- end }}
{{- define "bd.selector" -}}
app.kubernetes.io/name: {{ include "bd.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}
{{- define "bd.claim" -}}{{ .Values.persistence.existingClaim | default (printf "%s-data" (include "bd.fullname" .)) }}{{- end }}
{{- define "bd.envSecret" -}}{{ .Values.secret.existingSecret | default (printf "%s-env" (include "bd.fullname" .)) }}{{- end }}
