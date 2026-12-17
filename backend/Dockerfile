FROM golang:1.26-alpine AS build
WORKDIR /src
COPY . .
RUN go mod tidy && gofmt -w *.go && go vet ./... && go test ./... && CGO_ENABLED=0 go build -tags=nomsgpack -trimpath -o /server .
FROM alpine:3.23
RUN apk add --no-cache ca-certificates tzdata
COPY --from=build /server /server
USER 65532:65532
ENTRYPOINT ["/server"]
