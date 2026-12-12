#include <cstdlib>
#include <new>

// Test-only allocation fence for the processing thread.
thread_local bool rendering = false;
void *operator new(std::size_t size) {
  if (rendering)
    std::abort();
  if (auto p = std::malloc(size ? size : 1))
    return p;
  throw std::bad_alloc();
}
void operator delete(void *p) noexcept { std::free(p); }
void operator delete(void *p, std::size_t) noexcept { std::free(p); }
void *operator new[](std::size_t size) { return ::operator new(size); }
void operator delete[](void *p) noexcept { std::free(p); }
void operator delete[](void *p, std::size_t) noexcept { std::free(p); }

