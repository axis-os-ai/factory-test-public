package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
)

// newMux returns a ServeMux configured identically to the one in main,
// allowing tests to exercise routing behaviour without binding a port.
func newMux() *http.ServeMux {
	mux := http.NewServeMux()
	mux.HandleFunc("/healthz", healthzHandler)
	return mux
}

func TestHealthzHandler(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name       string
		method     string
		path       string
		wantStatus int
		wantBody   string
	}{
		{
			name:       "GET /healthz returns 200 ok",
			method:     http.MethodGet,
			path:       "/healthz",
			wantStatus: http.StatusOK,
			wantBody:   "ok\n",
		},
		{
			name:       "POST /healthz returns 200 ok (all-methods behaviour)",
			method:     http.MethodPost,
			path:       "/healthz",
			wantStatus: http.StatusOK,
			wantBody:   "ok\n",
		},
		{
			name:       "GET /unknown returns 404",
			method:     http.MethodGet,
			path:       "/unknown",
			wantStatus: http.StatusNotFound,
			wantBody:   "",
		},
	}

	mux := newMux()

	for _, tc := range tests {
		tc := tc // capture range variable
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			req := httptest.NewRequest(tc.method, tc.path, nil)
			rec := httptest.NewRecorder()

			mux.ServeHTTP(rec, req)

			res := rec.Result()
			defer res.Body.Close()

			if res.StatusCode != tc.wantStatus {
				t.Errorf("status: got %d, want %d", res.StatusCode, tc.wantStatus)
			}

			if tc.wantBody != "" {
				body, err := io.ReadAll(res.Body)
				if err != nil {
					t.Fatalf("reading body: %v", err)
				}
				if got := string(body); got != tc.wantBody {
					t.Errorf("body: got %q, want %q", got, tc.wantBody)
				}
			}
		})
	}
}