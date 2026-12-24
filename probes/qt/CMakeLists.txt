cmake_minimum_required(VERSION 3.21)
project(qt_probe LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
find_package(Qt6 6.4 REQUIRED COMPONENTS Quick)
qt_standard_project_setup()

set(CORE_DIR ${CMAKE_CURRENT_SOURCE_DIR}/core)
set(CORE_LIB ${CORE_DIR}/target/release/libqt_probe_core.a)
add_custom_target(core
    COMMAND cargo build --release --locked --manifest-path ${CORE_DIR}/Cargo.toml
    BYPRODUCTS ${CORE_LIB}
    USES_TERMINAL)

qt_add_executable(qt-probe main.cpp)
add_dependencies(qt-probe core)
qt_add_resources(qt-probe qml PREFIX "/" FILES Main.qml)
target_compile_options(qt-probe PRIVATE -Wall -Wextra -Werror)
target_link_libraries(qt-probe PRIVATE Qt6::Quick ${CORE_LIB} dl pthread)
